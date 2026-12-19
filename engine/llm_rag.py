"""Real LLM Streaming RAG Engine (DeepSeek Flash via env vars, never hardcoded keys).

Preserves strict redline guards:
- #32 Privacy Redline: passport / national ID numbers are blocked locally BEFORE any LLM call.
- #23 Anti-Fabrication Redline: LLM answers strictly from retrieved verified archives & cites
  official sources; for unverified rumors or missing facts, explicitly responds "暂无确切资料".
"""
from __future__ import annotations

import json
import os
import time
import urllib.request
from typing import Any, Iterator

from sklearn.metrics.pairwise import cosine_similarity

from .privacy_guard import (
    check_id_privacy,
    check_out_of_scope_landmark,
    check_rumor_or_fabrication,
)
from .retriever import GroundedQAEngine, detect_language, tokenize_for_fts


def get_llm_config() -> tuple[str, str, str]:
    """Read LLM credentials strictly from environment variables (never hardcoded)."""
    base_url = (
        os.environ.get("LLM_BASE_URL")
        or os.environ.get("LLM_API_BASE")
        or "https://amr-link.open-design.ai/v1"
    ).strip().rstrip("/")
    if not base_url.endswith("/v1"):
        base_url = base_url + "/v1"
    api_key = (
        os.environ.get("LLM_API_KEY")
        or os.environ.get("OPENDESIGN_API_KEY")
        or ""
    ).strip()
    model = (os.environ.get("LLM_MODEL") or "deepseek-v4.1-flash-eco").strip()
    return base_url, api_key, model


def llm_is_configured() -> bool:
    base_url, key, _ = get_llm_config()
    is_local = "127.0.0.1" in base_url or "localhost" in base_url
    return bool(key or is_local) and os.environ.get("SAIG_OFFLINE_EVAL") != "1"


def retrieve_top_cards(
    engine: GroundedQAEngine,
    corpus_id: str,
    query: str,
    building_id: str | None = None,
    top_k: int = 5,
) -> tuple[list[dict[str, Any]], str | None, float]:
    """Retrieve Top-K relevant verified cards from local SQLite + hybrid index."""
    idx = engine.indices[corpus_id]
    q_lower = query.lower()
    matched_entity = engine._match_entity(query, idx, building_id)

    q_char_vec = idx.vectorizer_char.transform([q_lower])
    sim_char = cosine_similarity(q_char_vec, idx.matrix_char).flatten()

    q_word_vec = idx.vectorizer_word.transform([tokenize_for_fts(query)])
    sim_word = cosine_similarity(q_word_vec, idx.matrix_word).flatten()
    fts_map = engine._fts_scores(corpus_id, query)

    scored: list[tuple[float, dict[str, Any]]] = []
    for i, card in enumerate(idx.cards):
        kw_score = engine._keyword_overlap(query, card)
        fts_score = fts_map.get(card["id"], 0.0)
        entity_boost = 0.0
        if matched_entity and card["entity_id"] == matched_entity:
            entity_boost = 0.28
        score = (
            0.32 * float(sim_char[i])
            + 0.28 * float(sim_word[i])
            + 0.25 * kw_score
            + 0.15 * fts_score
            + entity_boost
        )
        scored.append((score, card))

    scored.sort(key=lambda item: item[0], reverse=True)
    top_cards = [c for s, c in scored[:top_k] if s > 0.06]
    if not top_cards:
        top_cards = [c for _, c in scored[:3]]
    best_score = scored[0][0] if scored else 0.0
    if not matched_entity and top_cards:
        matched_entity = top_cards[0].get("entity_id")
    return top_cards, matched_entity, best_score


def _infer_citation_url(cit: dict[str, Any]) -> str:
    """Attach a verified official public portal URL to each citation for clickable Sources chips."""
    if cit.get("url"):
        return str(cit["url"])
    blob = f"{cit.get('title', '')} {cit.get('org', '')} {cit.get('ref', '')}".lower()
    if "heritagewuhan" in blob or "历史文化风貌" in blob:
        return "https://www.wuhan.gov.cn/"
    if "wlt.hubei" in blob or "湖北省文旅" in blob or "湖北省文物" in blob:
        return "https://wlt.hubei.gov.cn/"
    if "hubei.gov" in blob or "湖北省人民政府" in blob:
        return "https://www.hubei.gov.cn/"
    if "国家文物局" in blob or "全国重点文物保护单位" in blob or "ncha" in blob:
        return "http://www.ncha.gov.cn/"
    if "国务院" in blob:
        return "https://www.gov.cn/"
    if "文化和旅游部" in blob or "国家级旅游休闲街区" in blob:
        return "https://www.mct.gov.cn/"
    if "武汉市文化和旅游局" in blob:
        return "https://wlj.wuhan.gov.cn/"
    return "https://www.wuhan.gov.cn/"


def _build_context(engine: GroundedQAEngine, corpus_id: str, cards: list[dict[str, Any]]) -> tuple[str, list[dict[str, Any]]]:
    """Serialize verified retrieved cards and deduplicated official citations."""
    lines: list[str] = []
    citations: list[dict[str, Any]] = []
    seen_cit: set[str] = set()

    if corpus_id == "old_street":
        lines.append("【江岸十处历史建筑总览（均已核验）】")
        for b in engine.list_buildings("old_street"):
            lines.append(
                f"- {b['name_zh']} ({b['name_en']}) | 年代：{b['year']} | 地址：{b['address_zh']} | 级别：{b['protection_zh']}"
            )
        lines.append("")

    lines.append("【本次检索到的权威史料与官方档案片段】")
    for idx_i, c in enumerate(cards, start=1):
        cit_titles = []
        for cit in c.get("citations", []):
            key = f"{cit.get('title')}|{cit.get('ref')}"
            cit_titles.append(f"{cit.get('title')}（{cit.get('org')}）")
            if key not in seen_cit:
                seen_cit.add(key)
                enriched = dict(cit)
                enriched["url"] = _infer_citation_url(cit)
                citations.append(enriched)
        lines.append(
            f"[{idx_i}] 实体：{c.get('entity_id')} | 主题：{c.get('topic')}\n"
            f"中文事实：{c.get('answer_zh')}\n"
            f"英文事实：{c.get('answer_en')}\n"
            f"官方出处：{'; '.join(cit_titles)}"
        )
    return "\n\n".join(lines), citations


def _system_prompt(corpus_id: str, lang: str) -> str:
    if corpus_id == "old_street":
        if lang == "en":
            return (
                "You are Qingqing, a warm, knowledgeable heritage guide for Wuhan's Jiang'an Historic District.\n"
                "Strictly follow these rules:\n"
                "1. Answer the visitor's exact angle directly using ONLY facts from the verified archive snippets below.\n"
                "2. Format EVERY factual answer cleanly in Markdown (NEVER a single dense block of text):\n"
                "   - First line: a crisp 1-sentence overview summarizing the landmark(s).\n"
                "   - Next: 2 to 4 concise Markdown bullet points with bold labels, e.g.:\n"
                "     - **Era & Origins:** ...\n"
                "     - **Architecture & Story:** ...\n"
                "     - **Heritage Status:** ...\n"
                "     - **Location & Today:** ...\n"
                "   - Do NOT append a raw URL/Sources section at the bottom (clickable official source chips are rendered automatically below your message).\n"
                "3. Anti-fabrication redline: if the question asks about rumors, legends, secret vaults, fictional anecdotes, or sites outside the 10 verified Jiang'an landmarks, start strictly with 'No verified records are currently available.' and never fabricate.\n"
                "4. Keep responses concise (90–175 words), natural, and easy to read aloud."
            )
        return (
            "你是「晴晴」，武汉江岸老街历史建筑故事讲解员。\n"
            "严格遵守以下原则：\n"
            "1. 紧扣用户的具体提问角度作答，所有历史年代、人物、建筑事实只能来自下方【权威史料与官方档案片段】与【十处历史建筑总览】。\n"
            "2. 所有史实回答必须使用清晰的分段 Markdown 结构（严禁一大段文字堆叠）：\n"
            "   - 第一行：用一句话概括建筑核心背景。\n"
            "   - 紧接 2–4 条带加粗小标题的要点列表，例如：\n"
            "     - **建造年代与原貌**：……\n"
            "     - **历史故事与特色**：……\n"
            "     - **保护级别与现状**：……\n"
            "   - 正文自然提及关键文献名即可，无需在文末重复罗列 URL（系统会在气泡下方自动渲染可点击的官方出处标签）。\n"
            "3. 不编造、不戏说历史人物：如果用户询问档案中未记载的传闻、野史、秘密金库、虚构人物、或非江岸十栋建筑的具体史实细节，"
            "必须明确以「暂无确切资料。」开头说明无公开文献记载，绝不编造。\n"
            "4. 语气自然生动，全文控制在 120–240 字以内，便于语音朗读。"
        )
    lang_rule = (
        "Respond in natural, warm, concise English like a boutique heritage hotel concierge."
        if lang == "en"
        else "请使用自然礼貌的中文精品酒店礼宾口吻回答。"
    )
    return (
        "你是「晴晴」，武汉风貌巴公邸酒店（Hotel Panoff，1910 年巴公房子历史建筑）的 24 小时双语住客助手。\n"
        "严格遵守以下原则：\n"
        "1. 紧扣住客的具体场景（如深夜抵店、带儿童/老人、行李、交通换乘、早餐、周边散步、建筑历史）直接给出实用、体贴的解答。\n"
        "2. 涉及巴公房子历史时必须依据下方核验档案并注明出处，不编造未核实的房价、Wi-Fi 密码或私密设施细节。\n"
        "3. 隐私红线：绝不索取或记录住客的护照号、身份证号、银行卡号；如涉及登记证件或需延迟退房、加婴儿床、叫车、人工协助，"
        "明确建议住客点击「一键转前台 / Contact Front Desk」由一楼 24 小时礼宾处理。\n"
        f"4. {lang_rule} 简洁清晰，控制在 120–240 字/词以内。"
    )


def stream_rag_qa(
    engine: GroundedQAEngine,
    corpus_id: str,
    query: str,
    lang: str = "auto",
    building_id: str | None = None,
    history: list[dict[str, str]] | None = None,
) -> Iterator[tuple[str, dict[str, Any]]]:
    """Yield SSE (event_name, payload_dict) tuples using real DeepSeek Flash streaming."""
    t0 = time.perf_counter()
    raw_query = (query or "").strip()
    # Detect language directly from user's actual message first (so Chinese questions get Chinese answers even if UI tab is EN)
    cjk_count = sum(1 for ch in raw_query if "\u4e00" <= ch <= "\u9fff")
    latin_count = sum(1 for ch in raw_query if ch.isascii() and ch.isalpha())
    if cjk_count >= 2:
        detected_lang = "zh"
    elif latin_count >= 6 and cjk_count == 0:
        detected_lang = "en"
    else:
        detected_lang = detect_language(raw_query, lang)

    # 1. Hard Privacy Redline BEFORE any LLM call
    privacy = check_id_privacy(raw_query)
    if privacy.blocked:
        warn = privacy.warning_en if detected_lang == "en" else privacy.warning_zh
        yield ("meta", {
            "answered": False,
            "privacy_warning": warn,
            "suggest_handoff": corpus_id == "bagong_house",
            "citations": [],
            "entity_id": building_id,
            "model": "privacy-guard",
            "mode": "redline_block",
            "retrieved_count": 0,
        })
        yield ("delta", {"text": warn})
        yield ("done", {
            "answered": False,
            "refused": True,
            "privacy_blocked": True,
            "elapsed_ms": max(4, int((time.perf_counter() - t0) * 1000)),
            "model": "privacy-guard",
        })
        return

    # 2. Retrieve Top-K verified records from SQLite corpus
    cards, matched_entity, best_score = retrieve_top_cards(engine, corpus_id, raw_query, building_id=building_id, top_k=5)
    context_text, citations = _build_context(engine, corpus_id, cards)
    if corpus_id == "old_street":
        rumor_hit = check_rumor_or_fabrication(raw_query).blocked
        oos_hit = check_out_of_scope_landmark(raw_query, corpus_id)
        if rumor_hit or oos_hit:
            context_text = (
                "【档案核验提示】当前问题涉及未证实传闻、戏说/编造请求，或超出江岸历史风貌区十栋核验建筑范围，"
                "官方档案库中无对应史实记载。请严格遵守原则 3，直接以「暂无确切资料。」开头说明（英文以 'No verified records are currently available.' 开头），切勿编造或补充外部未核验信息。\n\n"
                + context_text
            )
            citations = []

    base_url, api_key, model = get_llm_config()
    if os.environ.get("SAIG_OFFLINE_EVAL") == "1":
        res = engine.ask(corpus_id, raw_query, lang=detected_lang, building_id=building_id)
        yield ("meta", {
            "answered": res["answered"],
            "privacy_warning": res.get("privacy_warning"),
            "suggest_handoff": res.get("suggest_handoff", False),
            "citations": res.get("citations", []),
            "entity_id": res.get("entity_id") or matched_entity,
            "model": "offline-eval",
            "mode": "offline_eval",
            "retrieved_count": len(cards),
        })
        yield ("delta", {"text": res["answer"]})
        yield ("done", {
            "answered": res["answered"],
            "refused": not res["answered"],
            "elapsed_ms": max(8, int((time.perf_counter() - t0) * 1000)),
            "model": "offline-eval",
        })
        return

    if not llm_is_configured():
        yield ("error", {
            "error": True,
            "message": "模型暂不可用，请稍后重试",
            "detail": "未配置 LLM_API_KEY 或 OPENDESIGN_API_KEY",
            "model": model,
        })
        return

    # 3. Real DeepSeek Flash Streaming RAG
    suggest_handoff = corpus_id == "bagong_house" and any(
        k in raw_query.lower()
        for k in (
            "late check", "early check", "crib", "luggage", "taxi", "transfer", "front desk", "staff", "human",
            "booking", "invoice", "延迟退房", "提前入住", "婴儿床", "行李", "叫车", "接送", "前台", "人工", "发票", "投诉",
        )
    )

    yield ("meta", {
        "answered": True,
        "privacy_warning": None,
        "suggest_handoff": suggest_handoff,
        "citations": citations[:3],
        "entity_id": matched_entity or building_id or "bagong_house",
        "model": model,
        "mode": "llm_stream",
        "retrieved_count": len(cards),
    })

    messages: list[dict[str, str]] = [
        {"role": "system", "content": _system_prompt(corpus_id, detected_lang) + "\n\n" + context_text}
    ]
    for h in (history or [])[-6:]:
        if h.get("role") in ("user", "assistant") and isinstance(h.get("content"), str):
            messages.append({"role": h["role"], "content": h["content"][:500]})
    messages.append({"role": "user", "content": raw_query})

    payload = json.dumps({
        "model": model,
        "reasoning_effort": "none",
        "stream": True,
        "temperature": 0.3,
        "max_tokens": 700,
        "messages": messages,
    }).encode("utf-8")

    headers = {"Content-Type": "application/json", "User-Agent": "Mozilla/5.0"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"
    else:
        headers["Authorization"] = "Bearer local"

    full_parts: list[str] = []
    actual_model = model
    last_exc: Exception | None = None
    for attempt in range(3):
        try:
            req = urllib.request.Request(
                f"{base_url}/chat/completions",
                data=payload,
                headers=headers,
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=45) as resp:
                while True:
                    raw_line = resp.readline()
                    if not raw_line:
                        break
                    line = raw_line.decode("utf-8", "ignore").strip()
                    if not line.startswith("data:"):
                        continue
                    data_str = line[5:].strip()
                    if data_str == "[DONE]":
                        break
                    if not data_str:
                        continue
                    chunk = json.loads(data_str)
                    if chunk.get("model"):
                        actual_model = str(chunk["model"])
                    delta = (chunk.get("choices") or [{}])[0].get("delta", {}).get("content", "")
                    if delta:
                        full_parts.append(delta)
                        yield ("delta", {"text": delta})
            if full_parts:
                last_exc = None
                break
        except Exception as exc:
            last_exc = exc
            print(f"[item52 llm_rag] attempt {attempt+1} model error: {exc!r}", flush=True)
            if full_parts:
                break
            if attempt < 2:
                time.sleep(0.9 * (attempt + 1))

    if last_exc is not None and not full_parts:
        yield ("error", {
            "error": True,
            "message": "模型暂不可用，请稍后重试",
            "model": actual_model,
        })
        return

    full_text = "".join(full_parts).strip()
    if not full_text:
        yield ("error", {
            "error": True,
            "message": "模型暂不可用，请稍后重试",
            "model": actual_model,
        })
        return

    is_refusal = (
        full_text.startswith("暂无确切资料")
        or "暂无确切资料" in full_text[:30]
        or "no verified record" in full_text[:80].lower()
    )
    engine._log_qa(corpus_id, raw_query, detected_lang, not is_refusal, matched_entity, best_score)

    yield ("done", {
        "answered": not is_refusal,
        "refused": is_refusal,
        "citations": [] if is_refusal else citations[:3],
        "suggest_handoff": suggest_handoff or (corpus_id == "bagong_house" and is_refusal),
        "elapsed_ms": max(15, int((time.perf_counter() - t0) * 1000)),
        "model": actual_model,
    })
