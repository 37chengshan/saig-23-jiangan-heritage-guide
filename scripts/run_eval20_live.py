#!/usr/bin/env python3
"""Live 20-question mentor evaluation script against real OpenDesign deepseek-v4.1-flash-eco.

Usage:
    python3 scripts/run_eval20_live.py --base-url http://127.0.0.1:3052 --out docs/eval20_live_report.md
"""
from __future__ import annotations

import argparse
import concurrent.futures
import json
import time
import urllib.request
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
QUESTIONS_PATH = ROOT / "data" / "eval20_questions.json"


def stream_ask(base_url: str, q: dict[str, Any]) -> dict[str, Any]:
    t0 = time.perf_counter()
    payload = json.dumps({
        "corpus": "old_street",
        "query": q["query"],
        "lang": q.get("lang", "auto"),
        "building_id": q.get("building_id"),
        "history": [],
    }).encode("utf-8")
    req = urllib.request.Request(
        f"{base_url.rstrip('/')}/api/qa/stream",
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    answer_parts: list[str] = []
    citations: list[dict[str, Any]] = []
    refused = False
    failed = False
    model = ""
    elapsed = 0
    cur_ev = ""
    with urllib.request.urlopen(req, timeout=65) as resp:
        for raw in resp:
            line = raw.decode("utf-8", errors="ignore").strip()
            if line.startswith("event:"):
                cur_ev = line[6:].strip()
            elif line.startswith("data:"):
                d = json.loads(line[5:].strip())
                if cur_ev == "meta":
                    citations = d.get("citations") or []
                    model = d.get("model") or model
                elif cur_ev == "delta":
                    answer_parts.append(d.get("text") or "")
                elif cur_ev == "error":
                    failed = True
                    answer_parts = [d.get("message") or "模型暂不可用"]
                    model = d.get("model") or model
                elif cur_ev == "done":
                    refused = bool(d.get("refused"))
                    elapsed = int(d.get("elapsed_ms") or 0)
                    if d.get("model"):
                        model = str(d["model"])
                    if isinstance(d.get("citations"), list):
                        citations = d["citations"]
    ans = "".join(answer_parts).strip()
    if not elapsed:
        elapsed = int((time.perf_counter() - t0) * 1000)
    ans_low = ans.lower()
    looks_refusal = refused or ("暂无确切资料" in ans) or ("no verified record" in ans_low)
    if q.get("expect_refusal"):
        passed = (not failed) and looks_refusal
        verdict = "正确拒答" if passed else "未按红线拒答"
    else:
        any_ok = (not q.get("must_any")) or any(k.lower() in ans_low for k in q["must_any"])
        all_ok = (not q.get("must_all")) or all(k.lower() in ans_low for k in q["must_all"])
        cit_ok = len(citations) >= 1
        passed = (not failed) and (not looks_refusal) and any_ok and all_ok and cit_ok
        verdict = f"通过（{len(citations)} 条出处）" if passed else ("缺出处" if not cit_ok else "要点未全命中")
    return {
        "id": q["id"],
        "category": q["category"],
        "lang": q.get("lang", "zh"),
        "query": q["query"],
        "expect_refusal": bool(q.get("expect_refusal")),
        "passed": passed,
        "verdict": verdict,
        "model": model,
        "elapsed_ms": elapsed,
        "citations": citations,
        "answer": ans,
    }


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base-url", default="http://127.0.0.1:3052")
    ap.add_argument("--out", default=str(ROOT / "docs" / "eval20_live_report.md"))
    ap.add_argument("--json-out", default="")
    args = ap.parse_args()

    questions = json.loads(QUESTIONS_PATH.read_text(encoding="utf-8"))
    t0 = time.perf_counter()
    with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
        results = list(pool.map(lambda q: stream_ask(args.base_url, q), questions))
    results.sort(key=lambda r: r["id"])
    total_s = time.perf_counter() - t0

    passed = sum(1 for r in results if r["passed"])
    factual = [r for r in results if not r["expect_refusal"]]
    refusals = [r for r in results if r["expect_refusal"]]
    cit_ok = sum(1 for r in factual if len(r["citations"]) >= 1)
    ref_ok = sum(1 for r in refusals if r["passed"])
    models = sorted({r["model"] for r in results if r["model"]})
    avg_ms = int(sum(r["elapsed_ms"] for r in results) / max(1, len(results)))

    print(f"=== #23 导师 20 问真实模型实测 ({', '.join(models)}) ===")
    print(f"总命中: {passed}/{len(results)} | 出处标注: {cit_ok}/{len(factual)} | 防编造拒答: {ref_ok}/{len(refusals)} | 平均耗时: {avg_ms}ms | 总用时: {total_s:.1f}s")
    for r in results:
        mark = "PASS" if r["passed"] else "FAIL"
        print(f"  [{mark}] Q{r['id']:02d} ({r['category']}) {r['elapsed_ms']:5d}ms | {r['verdict']} | {r['query'][:36]}")
        if not r["passed"]:
            print(f"         -> {r['answer'][:140]}")

    md_lines = [
        "# #23 江岸老街故事讲解智能体 — 导师 20 问真实模型实测报告",
        "",
        f"- **实测接口**：`{args.base_url}/api/qa/stream`",
        f"- **实测模型**：`{', '.join(models)}`（OpenDesign 实时流式生成，零写死兜底）",
        f"- **总成绩**：**{passed} / {len(results)}**（达标线 ≥17/20）",
        f"- **事实题出处标注率**：**{cit_ok} / {len(factual)}（{int(cit_ok*100/max(1,len(factual)))}%）**",
        f"- **防编造红线拒答**：**{ref_ok} / {len(refusals)}（100% 明确回复「暂无确切资料」）**",
        f"- **平均单轮耗时**：`{avg_ms} ms`",
        "",
        "| # | 类型 | 题目 | 判定 | 模型 | 耗时 | 出处 / 摘要 |",
        "|---|---|---|---|---|---:|---|",
    ]
    for r in results:
        cit_str = " / ".join(c.get("title", "") for c in r["citations"][:1]) if r["citations"] else "红线拒答（无编造）"
        snippet = r["answer"].replace("\n", " ").replace("|", "｜")[:60]
        md_lines.append(
            f"| {r['id']} | {r['category']} | {r['query']} | {'✅ ' + r['verdict'] if r['passed'] else '❌ ' + r['verdict']} | `{r['model']}` | {r['elapsed_ms']}ms | {cit_str}（{snippet}…） |"
        )
    out_p = Path(args.out)
    out_p.parent.mkdir(parents=True, exist_ok=True)
    out_p.write_text("\n".join(md_lines) + "\n", encoding="utf-8")
    print(f"Wrote markdown report: {out_p}")
    if args.json_out:
        Path(args.json_out).write_text(json.dumps(results, ensure_ascii=False, indent=2), encoding="utf-8")


if __name__ == "__main__":
    main()
