"""FastAPI unified server for SAIG item52 (#23 Old Street Guide & #32 Bagong House Guest Assistant)."""
from __future__ import annotations

import asyncio
import csv
import hashlib
import io
import json
import os
import re
import struct
import tempfile
import urllib.request
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse, Response, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from engine.llm_rag import get_llm_config, llm_is_configured, stream_rag_qa
from engine.privacy_guard import check_id_privacy
from engine.retriever import GroundedQAEngine
from engine.schema import DATA_DIR, DB_PATH, get_connection, seed_corpora

BASE_DIR = Path(__file__).resolve().parent
WEB_DIR = BASE_DIR / "web"


def _load_optional_dotenv() -> None:
    """Load optional local .env file without overriding already-exported environment variables."""
    env_path = BASE_DIR / ".env"
    if not env_path.is_file():
        return
    try:
        for raw in env_path.read_text(encoding="utf-8").splitlines():
            line = raw.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            k = k.strip()
            v = v.strip().strip('"').strip("'")
            if k and v and not os.environ.get(k):
                os.environ[k] = v
    except Exception:
        pass


_load_optional_dotenv()

seed_corpora(DB_PATH)
engine = GroundedQAEngine(DB_PATH)

app = FastAPI(title="江岸老街讲解与巴公房子礼宾", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class QARequest(BaseModel):
    corpus: Literal["old_street", "bagong_house"] = "old_street"
    query: str = Field(..., min_length=1, max_length=500)
    lang: Literal["auto", "zh", "en"] = "auto"
    building_id: str | None = None
    history: list[dict[str, str]] = Field(default_factory=list)


class HandoffCreate(BaseModel):
    guest_label: str = Field(default="住客 / Guest", max_length=60)
    room_number: str = Field(default="待到店确认", max_length=24)
    category: str = Field(..., min_length=1, max_length=40)
    lang: Literal["zh", "en"] = "zh"
    note: str = Field(default="", max_length=500)


class HandoffPatch(BaseModel):
    status: Literal["pending", "accepted", "resolved"]
    staff_reply: str = Field(default="", max_length=400)


class SessionUpsert(BaseModel):
    id: str = Field(..., min_length=1, max_length=80)
    corpus: Literal["old_street", "bagong_house"] = "old_street"
    title: str = Field(..., min_length=1, max_length=200)
    building_id: str | None = None
    turns: list[dict[str, object]] = Field(default_factory=list)
    is_demo: bool = False


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=1200)
    lang: Literal["en", "zh"] = "en"
    voice: str = Field(default="", max_length=40)


_TTS_CACHE_DIR = Path(tempfile.gettempdir()) / "saig_item52_tts_cache_v2"
_SSE_SUBSCRIBERS: dict[str, set[tuple[asyncio.AbstractEventLoop, asyncio.Queue[tuple[str, dict[str, object]]]]]] = {}


def _publish_sse(topic: str, event_name: str, payload: dict[str, object]) -> None:
    """Thread-safe non-blocking SSE broadcast to all active subscribers of a topic."""
    subs = list(_SSE_SUBSCRIBERS.get(topic, set()))
    for loop, q in subs:
        def _put(target_q: asyncio.Queue[tuple[str, dict[str, object]]] = q) -> None:
            if target_q.full():
                try:
                    target_q.get_nowait()
                except Exception:
                    pass
            try:
                target_q.put_nowait((event_name, payload))
            except Exception:
                pass

        try:
            loop.call_soon_threadsafe(_put)
        except Exception:
            pass


def reset_demo_data() -> dict[str, int]:
    """Reset SQLite DB to clean demo state: wipe test tickets & duplicate sessions, re-seed 1901-1910 corpora & clean samples."""
    counts = seed_corpora(DB_PATH)
    engine._load_indices()
    now_iso = datetime.now(timezone.utc).isoformat()
    conn = get_connection(DB_PATH)
    cur = conn.cursor()
    cur.execute("DELETE FROM handoff_tickets;")
    cur.execute("DELETE FROM chat_sessions;")
    cur.execute("DELETE FROM qa_logs;")

    clean_tickets = [
        (
            "FD-0920-A108",
            "Ms. Clara Bennett",
            "302",
            "Late Check-out / 延迟退房",
            "en",
            "Request late check-out until 13:30 before airport train",
            "pending",
            "",
            now_iso,
            now_iso,
        ),
        (
            "FD-0942-B214",
            "周先生",
            "408",
            "Heritage Walk / 老街导览预约",
            "zh",
            "预约下午 15:00 黎黄陂路与平和打包厂双语漫步讲解",
            "pending",
            "",
            now_iso,
            now_iso,
        ),
        (
            "FD-0835-C309",
            "Mr. Henri Martin",
            "215",
            "Transit & Taxi / 路线与叫车",
            "en",
            "Morning taxi to Hankou Railway Station",
            "resolved",
            "Taxi arranged at Dongting St entrance",
            now_iso,
            now_iso,
        ),
    ]
    cur.executemany(
        """
        INSERT INTO handoff_tickets (ticket_code, guest_label, room_number, category, lang, note, status, staff_reply, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        clean_tickets,
    )

    clean_sessions = [
        (
            "demo_23_bagong_origin",
            "old_street",
            "巴公房子（1901–1910）建造历史与红砖形制",
            "bagong_house",
            json.dumps([
                {
                    "id": "t_demo_bg_1",
                    "query": "巴公房子是什么时候建成的？建筑外观有什么特点？",
                    "loading": False,
                    "streaming": False,
                    "elapsed": 620,
                    "answer": (
                        "巴公房子（1901–1910）是近代汉口首座多层高端公寓，也是中俄“万里茶道”的重要历史见证。\n"
                        "- **建造年代与业主**：始建于 1901 年、1910 年正式落成，由俄国茶商 J.K. 巴诺夫出资兴建。\n"
                        "- **锐角红砖形制**：平面呈独特的锐角三角形，由大巴公与小巴公围合内院，保护修缮中逐一甄别修复约 56 万块清水老红砖。\n"
                        "- **文保认定**：2019 年列入《中国世界文化遗产预备名单》（万里茶道），2021 年获批第八批湖北省文物保护单位。"
                    ),
                    "citations": [
                        {
                            "entity_id": "bagong_house",
                            "title": "《武汉市优秀历史建筑保护图录》与武汉市人民政府公开资料",
                            "org": "武汉市人民政府 / 武汉市自然资源和规划局",
                            "ref": "wuhan.gov.cn 巴公房子历史沿革公开档案",
                            "url": "https://www.wuhan.gov.cn/",
                        },
                        {
                            "entity_id": "bagong_house",
                            "title": "湖北省人民政府关于公布第八批湖北省文物保护单位的通知",
                            "org": "湖北省人民政府",
                            "ref": "2021年12月9日公告",
                            "url": "https://www.hubei.gov.cn/",
                        },
                    ],
                    "refusal": False,
                    "privacyBlocked": False,
                    "handoffSuggested": False,
                    "entityId": "bagong_house",
                    "failed": False,
                }
            ], ensure_ascii=False),
            1,
            now_iso,
        ),
        (
            "demo_23_pinghe_industrial",
            "old_street",
            "平和打包厂旧址工业遗产与文创活化",
            "pinghe_packing",
            json.dumps([
                {
                    "id": "t_demo_ph_1",
                    "query": "平和打包厂旧址是哪一年建造的？现在改造成什么空间了？",
                    "loading": False,
                    "streaming": False,
                    "elapsed": 540,
                    "answer": (
                        "平和打包厂旧址建于 1905 年，是汉口现存最完整的早期近代大型机械打包厂工业遗产。\n"
                        "- **历史原貌**：位于江岸区青岛路 10 号，由英商平和洋行创办，保留了大跨度钢梁与早期钢筋混凝土楼板结构。\n"
                        "- **活化现状**：列为武汉市文物保护单位及市级一级工业遗产，现保护性修缮为集展览、书店与文化创意办公于一体的开放园区。"
                    ),
                    "citations": [
                        {
                            "entity_id": "pinghe_packing",
                            "title": "武汉市文物保护单位名录与武汉市工业遗产保护清单",
                            "org": "武汉市文化和旅游局",
                            "ref": "青岛路10号工业遗产档案",
                            "url": "https://wlj.wuhan.gov.cn/",
                        }
                    ],
                    "refusal": False,
                    "privacyBlocked": False,
                    "handoffSuggested": False,
                    "entityId": "pinghe_packing",
                    "failed": False,
                }
            ], ensure_ascii=False),
            1,
            now_iso,
        ),
    ]
    cur.executemany(
        """
        INSERT INTO chat_sessions (id, corpus_id, title, building_id, turns_json, is_demo, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        clean_sessions,
    )
    conn.commit()
    conn.close()
    return {
        "buildings": counts["buildings"],
        "fact_cards": counts["fact_cards"],
        "tickets": len(clean_tickets),
        "sessions": len(clean_sessions),
    }


def _shape_expressive_phrasing(text: str, lang: str) -> str:
    """Shape clean text with natural spoken phrasing, rhythm, and pause cues for expressive DeepSeek TTS."""
    s = " ".join(text.split()).strip()
    if lang == "zh":
        # Turn stiff label colons like "建造年代与原貌：..." into a natural spoken pause "建造年代与原貌——……"
        s = re.sub(r"^([^，。！？：]{2,12})[:：]\s*", r"\1，", s)
        s = s.replace("（", "，").replace("）", "，")
        s = re.sub(r"\s*/\s*", "、", s)
        s = re.sub(r"[，,]{2,}", "，", s)
        s = re.sub(r"(\d{4})[–—-](\d{4})", r"\1至\2", s)
    else:
        s = re.sub(r"^([A-Za-z0-9 &'\-]{2,28}):\s*", r"\1 — ", s)
        s = re.sub(r"\s*/\s*", ", ", s)
        s = re.sub(r"\s{2,}", " ", s)
    return s.strip()


def _get_deepseek_voice_key() -> str:
    return (os.environ.get("DEEPSEEK_TTS_API_KEY") or os.environ.get("DEEPSEEK_TOOLS_API_KEY") or os.environ.get("DEEPSEEK_API_KEY") or "").strip()


def _normalize_wav(raw: bytes) -> bytes:
    """Fix streaming RIFF/data 0xffffffff placeholder sizes so all browsers decode duration cleanly."""
    if len(raw) < 12 or raw[:4] != b"RIFF" or raw[8:12] != b"WAVE":
        return raw
    buf = bytearray(raw)
    if struct.unpack_from("<I", buf, 4)[0] == 0xFFFFFFFF:
        struct.pack_into("<I", buf, 4, len(buf) - 8)
    offset = 12
    while offset + 8 <= len(buf):
        chunk_id = bytes(buf[offset : offset + 4])
        size = struct.unpack_from("<I", buf, offset + 4)[0]
        if chunk_id == b"data":
            if size == 0xFFFFFFFF:
                struct.pack_into("<I", buf, offset + 4, len(buf) - offset - 8)
            break
        offset += 8 + size + (size % 2)
    return bytes(buf)


def _synthesize_deepseek_tts(clean_text: str, lang: str, voice_override: str = "") -> tuple[bytes, str, str] | None:
    """Primary TTS: Official DeepSeek /v1/tools/tts (voices: stella / tide, auto EN/ZH, wav)."""
    key = _get_deepseek_voice_key()
    if not key or os.environ.get("SAIG_OFFLINE_EVAL") == "1":
        return None
    base = (os.environ.get("DEEPSEEK_TTS_BASE_URL") or "https://api.deepseek.com").strip().rstrip("/")
    voice_id = (voice_override or os.environ.get("DEEPSEEK_TTS_VOICE") or "stella").strip().lower()
    if voice_id not in ("stella", "tide"):
        voice_id = "stella"
    phrased = _shape_expressive_phrasing(clean_text, lang)
    payload = json.dumps({
        "text": phrased,
        "voice_id": voice_id,
        "format": "wav",
        "filter_markdown": True,
    }).encode("utf-8")
    url = f"{base}/v1/tools/tts"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {key}",
        "User-Agent": "Mozilla/5.0",
    }
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=25) as resp:
                raw = resp.read()
            if len(raw) > 1000 and raw[:4] == b"RIFF" and raw[8:12] == b"WAVE":
                return _normalize_wav(raw), "audio/wav", f"DeepSeek TTS ({voice_id})"
        except Exception as exc:
            print(f"[item52 tts] deepseek attempt {attempt + 1} err: {exc!r}", flush=True)
    return None


@app.post("/api/asr")
async def transcribe_asr(request: Request) -> dict[str, object]:
    """DeepSeek Official ASR (/v1/tools/asr): accepts 16kHz 16-bit PCM WAV or Ogg Opus (<=8MiB)."""
    key = _get_deepseek_voice_key()
    if not key:
        raise HTTPException(status_code=503, detail="语音识别暂不可用，请改用文字输入")
    raw = await request.body()
    if not raw:
        raise HTTPException(status_code=400, detail="未收到音频数据")
    if len(raw) > 8 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="录音文件超过 8MB 上限")
    ctype = (request.headers.get("content-type") or "audio/wav").split(";")[0].strip().lower()
    ext = "ogg" if "ogg" in ctype else "wav"
    base = (os.environ.get("DEEPSEEK_TTS_BASE_URL") or "https://api.deepseek.com").strip().rstrip("/")
    boundary = f"----SaigAsr{uuid.uuid4().hex}"
    body_parts = [
        f"--{boundary}\r\n".encode("utf-8"),
        f'Content-Disposition: form-data; name="file"; filename="speech.{ext}"\r\n'.encode("utf-8"),
        f"Content-Type: {ctype}\r\n\r\n".encode("utf-8"),
        raw,
        f"\r\n--{boundary}--\r\n".encode("utf-8"),
    ]
    multipart = b"".join(body_parts)
    req = urllib.request.Request(
        f"{base}/v1/tools/asr",
        data=multipart,
        headers={
            "Authorization": f"Bearer {key}",
            "Content-Type": f"multipart/form-data; boundary={boundary}",
            "User-Agent": "Mozilla/5.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=45) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except Exception as exc:
        print(f"[item52 asr] deepseek err: {exc!r}", flush=True)
        raise HTTPException(status_code=502, detail="语音识别暂时不可用，请重试")
    text = str(data.get("text") or "").strip()
    if not text:
        raise HTTPException(status_code=422, detail="没有听清，请再说一次")
    return {
        "text": text,
        "duration_ms": data.get("duration_ms") or 0,
        "engine": "deepseek-asr",
    }


@app.post("/api/tts")
def synthesize_tts(req: TTSRequest) -> Response:
    clean = " ".join(req.text.split())
    if not clean:
        raise HTTPException(status_code=422, detail="没有可朗读的文字")
    voice = (req.voice or os.getenv("DEEPSEEK_TTS_VOICE") or "stella").strip().lower()
    if voice not in ("stella", "tide"):
        raise HTTPException(status_code=422, detail="不支持该音色")
    digest = hashlib.sha256(f"deepseek-only-v1|{req.lang}|{voice}|{clean}".encode()).hexdigest()
    cache = _TTS_CACHE_DIR / f"{digest}.wav"
    audio = cache.read_bytes() if cache.is_file() else b""
    if len(audio) < 1000 or audio[:4] != b"RIFF" or audio[8:12] != b"WAVE":
        result = _synthesize_deepseek_tts(clean, req.lang, voice)
        if result is None:
            raise HTTPException(status_code=503, detail="语音讲解暂不可用，请稍后重试")
        audio = result[0]
        try:
            cache.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=cache.parent, delete=False) as tmp:
                tmp.write(audio)
            os.replace(tmp.name, cache)
        except OSError:
            pass  # Playback does not depend on a writable cache.
    return Response(content=audio, media_type="audio/wav", headers={
        "X-TTS-Voice": f"DeepSeek TTS ({voice})", "X-TTS-Engine": "deepseek-tts",
        "Cache-Control": "private, no-store",
    })


def _load_rich_buildings() -> dict[str, object]:
    p = DATA_DIR / "buildings_rich.json"
    if not p.exists():
        return {"map_attribution": "", "buildings": {}}
    return json.loads(p.read_text(encoding="utf-8"))


@app.get("/api/health")
def health() -> dict[str, object]:
    _, _, model_name = get_llm_config()
    return {
        "status": "ok",
        "offline_ready": True,
        "llm_enabled": llm_is_configured(),
        "llm_model": model_name,
        "voice_enabled": bool(_get_deepseek_voice_key()),
        "corpora": list(engine.indices.keys()),
        "buildings_count": len(engine.list_buildings("old_street")),
    }


@app.get("/api/buildings")
def get_buildings() -> dict[str, object]:
    rich_doc = _load_rich_buildings()
    rich_map = rich_doc.get("buildings") or {}
    items = []
    for b in engine.list_buildings("old_street"):
        merged = dict(b)
        extra = rich_map.get(b["id"]) or {}
        if isinstance(extra, dict):
            merged.update(extra)
        items.append(merged)
    return {
        "map_attribution": rich_doc.get("map_attribution", ""),
        "items": items,
    }


@app.get("/api/eval20/questions")
def get_eval20_questions() -> dict[str, object]:
    p = DATA_DIR / "eval20_questions.json"
    items = json.loads(p.read_text(encoding="utf-8")) if p.exists() else []
    return {"count": len(items), "items": items}


@app.get("/api/sessions")
def list_sessions(corpus: Literal["old_street", "bagong_house"] = Query(default="old_street")) -> dict[str, object]:
    conn = get_connection(DB_PATH)
    rows = conn.execute(
        "SELECT id, corpus_id, title, building_id, turns_json, is_demo, updated_at FROM chat_sessions WHERE corpus_id = ? ORDER BY updated_at DESC LIMIT 20",
        (corpus,),
    ).fetchall()
    conn.close()
    items = []
    for r in rows:
        try:
            turns = json.loads(r["turns_json"])
        except Exception:
            turns = []
        items.append({
            "id": r["id"],
            "corpus": r["corpus_id"],
            "title": r["title"],
            "buildingId": r["building_id"],
            "turns": turns,
            "isDemo": bool(r["is_demo"]),
            "updatedAt": r["updated_at"],
        })
    return {"count": len(items), "items": items}


@app.post("/api/sessions")
def upsert_session(req: SessionUpsert) -> dict[str, object]:
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection(DB_PATH)
    conn.execute(
        """
        INSERT INTO chat_sessions (id, corpus_id, title, building_id, turns_json, is_demo, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
            title = excluded.title,
            building_id = excluded.building_id,
            turns_json = excluded.turns_json,
            is_demo = excluded.is_demo,
            updated_at = excluded.updated_at
        """,
        (
            req.id,
            req.corpus,
            req.title.strip()[:200],
            req.building_id,
            json.dumps(req.turns, ensure_ascii=False),
            1 if req.is_demo else 0,
            now,
        ),
    )
    conn.commit()
    conn.close()
    return {"ok": True, "id": req.id, "updatedAt": now}


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str) -> dict[str, object]:
    conn = get_connection(DB_PATH)
    conn.execute("DELETE FROM chat_sessions WHERE id = ?", (session_id,))
    conn.commit()
    conn.close()
    return {"ok": True, "id": session_id}


@app.get("/api/quick-topics")
def get_quick_topics() -> dict[str, object]:
    payload = json.loads((DATA_DIR / "bagong_hotel_corpus.json").read_text(encoding="utf-8"))
    return {"items": payload.get("quick_topics", [])}


def _prefer_source_en(payload: dict[str, object], lang: str, query: str) -> dict[str, object]:
    cits = payload.get("citations")
    if not isinstance(cits, list) or not cits:
        return payload
    cjk = sum(1 for ch in (query or "") if "\u4e00" <= ch <= "\u9fff")
    latin = sum(1 for ch in (query or "") if ch.isascii() and ch.isalpha())
    is_en = payload.get("lang") == "en" or (lang == "en" and cjk < 2) or (cjk == 0 and latin >= 4)
    if not is_en:
        return payload
    payload["citations"] = [
        {**c, "title": c.get("source_en") or c.get("title"), "org": c.get("org_en") or c.get("org")}
        if isinstance(c, dict) else c
        for c in cits
    ]
    return payload


@app.post("/api/qa")
def ask_qa(req: QARequest) -> dict[str, object]:
    return _prefer_source_en(engine.ask(req.corpus, req.query, lang=req.lang, building_id=req.building_id), req.lang, req.query)


@app.post("/api/qa/stream")
def ask_qa_stream(req: QARequest) -> StreamingResponse:
    def _gen():
        for ev_name, payload in stream_rag_qa(
            engine,
            corpus_id=req.corpus,
            query=req.query,
            lang=req.lang,
            building_id=req.building_id,
            history=req.history,
        ):
            out = _prefer_source_en(dict(payload), req.lang, req.query) if isinstance(payload, dict) else payload
            yield f"event: {ev_name}\ndata: {json.dumps(out, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream; charset=utf-8",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/sources")
def get_sources(
    corpus: str | None = Query(default=None),
    format: Literal["json", "csv", "md"] = Query(default="json"),
):
    rows = engine.list_sources(corpus)
    if format == "json":
        return {"count": len(rows), "items": rows}
    if format == "csv":
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=["corpus_id", "card_id", "entity_id", "title", "org", "ref", "verified_type"])
        writer.writeheader()
        writer.writerows(rows)
        return PlainTextResponse(
            content=buf.getvalue(),
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="saig-item52-sources.csv"'},
        )
    lines = ["# 江岸老街史实与资料出处清单", "", "| 语料 | 实体 | 出处文献 | 发布机构 | 参考索引 |", "|---|---|---|---|---|"]
    for r in rows:
        lines.append(f"| {r['corpus_id']} | {r['entity_id']} | {r['title']} | {r['org']} | {r['ref']} |")
    return PlainTextResponse(
        content="\n".join(lines) + "\n",
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="saig-item52-sources.md"'},
    )


@app.post("/api/handoff")
def create_handoff(req: HandoffCreate) -> dict[str, object]:
    # Enforce #32 redline: never store passport / ID numbers in handoff tickets
    combined = f"{req.guest_label} {req.room_number} {req.note}"
    guard = check_id_privacy(combined)
    if guard.blocked:
        raise HTTPException(
            status_code=400,
            detail={
                "code": "privacy_id_redline",
                "message": guard.warning_en if req.lang == "en" else guard.warning_zh,
            },
        )

    now = datetime.now(timezone.utc).isoformat()
    ticket_code = f"FD-{datetime.now().strftime('%H%M')}-{uuid.uuid4().hex[:4].upper()}"
    conn = get_connection(DB_PATH)
    cur = conn.cursor()
    cur.execute(
        """
        INSERT INTO handoff_tickets (ticket_code, guest_label, room_number, category, lang, note, status, staff_reply, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'pending', '', ?, ?)
        """,
        (ticket_code, req.guest_label.strip(), req.room_number.strip(), req.category.strip(), req.lang, req.note.strip(), now, now),
    )
    ticket_id = cur.lastrowid
    conn.commit()
    row = dict(cur.execute("SELECT * FROM handoff_tickets WHERE id = ?", (ticket_id,)).fetchone())
    conn.close()
    _publish_sse("frontdesk", "handoff_created", {"ticket": row})
    return {
        "ticket": row,
        "eta_message": (
            f"Front desk notified (Ticket {ticket_code})."
            if req.lang == "en"
            else f"已一键通知一楼 24 小时前台（工单号 {ticket_code}）。"
        ),
    }


@app.get("/api/handoff")
def list_handoff() -> dict[str, object]:
    conn = get_connection(DB_PATH)
    rows = [dict(r) for r in conn.execute("SELECT * FROM handoff_tickets ORDER BY id DESC LIMIT 50").fetchall()]
    conn.close()
    return {"count": len(rows), "items": rows}


@app.patch("/api/handoff/{ticket_id}")
def update_handoff(ticket_id: int, req: HandoffPatch) -> dict[str, object]:
    now = datetime.now(timezone.utc).isoformat()
    conn = get_connection(DB_PATH)
    cur = conn.cursor()
    existing = cur.execute("SELECT * FROM handoff_tickets WHERE id = ?", (ticket_id,)).fetchone()
    if not existing:
        conn.close()
        raise HTTPException(status_code=404, detail="Ticket not found")
    cur.execute(
        "UPDATE handoff_tickets SET status = ?, staff_reply = ?, updated_at = ? WHERE id = ? AND status != 'resolved'",
        (req.status, req.staff_reply.strip(), now, ticket_id),
    )
    conn.commit()
    updated = dict(cur.execute("SELECT * FROM handoff_tickets WHERE id = ?", (ticket_id,)).fetchone())
    conn.close()
    _publish_sse("frontdesk", "handoff_updated", {"ticket": updated})
    return {"ticket": updated}


@app.get("/api/stream")
async def stream_events(request: Request, topic: str = Query(default="frontdesk")) -> StreamingResponse:
    """Real-time SSE channel (e.g. /api/stream?topic=frontdesk) for dual-window concierge sync."""
    loop = asyncio.get_running_loop()
    q: asyncio.Queue[tuple[str, dict[str, object]]] = asyncio.Queue(maxsize=128)
    subs = _SSE_SUBSCRIBERS.setdefault(topic, set())
    entry = (loop, q)
    subs.add(entry)

    async def _gen():
        try:
            yield f"event: connected\ndata: {json.dumps({'topic': topic, 'ok': True}, ensure_ascii=False)}\n\n"
            while True:
                if await request.is_disconnected():
                    break
                try:
                    ev_name, payload = await asyncio.wait_for(q.get(), timeout=15.0)
                    yield f"event: {ev_name}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
                except asyncio.TimeoutError:
                    yield ": heartbeat\n\n"
        finally:
            subs.discard(entry)

    return StreamingResponse(
        _gen(),
        media_type="text/event-stream; charset=utf-8",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/demo/reset")
def api_reset_demo() -> dict[str, object]:
    if os.environ.get("SAIG_ENABLE_DEMO_RESET") != "1":
        raise HTTPException(status_code=404)
    summary = reset_demo_data()
    _publish_sse("frontdesk", "demo_reset", summary)
    return {"ok": True, **summary}


app.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(str(WEB_DIR / "index.html"), headers={"Cache-Control": "no-store"})


@app.get("/hotel")
@app.get("/hotel/")
def hotel_index() -> FileResponse:
    return FileResponse(str(WEB_DIR / "index.html"), headers={"Cache-Control": "no-store"})


if __name__ == "__main__":
    import argparse
    import os
    import uvicorn

    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default=os.environ.get("HOST", "127.0.0.1"))
    parser.add_argument("--port", type=int, default=int(os.environ.get("PORT", "3052")))
    args = parser.parse_args()
    uvicorn.run(app, host=args.host, port=args.port)
