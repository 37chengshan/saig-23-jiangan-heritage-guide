"""FastAPI unified server for SAIG item52 (#23 Old Street Guide & #32 Bagong House Guest Assistant)."""
from __future__ import annotations

import base64
import csv
import hashlib
import io
import json
import os
import re
import shutil
import struct
import subprocess
import tempfile
import urllib.request
import uuid
import wave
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

app = FastAPI(title="SAIG item52 — 江岸老街讲解 & 巴公房子住客助手", version="1.0.0")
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
_TTS_VOICE_CACHE: dict[str, str] = {}


def _resolve_macos_voice(lang: str) -> str:
    if lang in _TTS_VOICE_CACHE:
        return _TTS_VOICE_CACHE[lang]
    default_v = "Samantha" if lang == "en" else "Tingting"
    if not shutil.which("say"):
        return default_v
    try:
        out = subprocess.check_output(["say", "-v", "?"], text=True, timeout=4)
        lines = out.splitlines()
        prefs = ["Samantha", "Daniel", "Karen", "Eddy (English (US))"] if lang == "en" else ["Tingting", "Meijia", "Eddy (Chinese (China mainland))", "Flo (Chinese (China mainland))"]
        for p in prefs:
            for ln in lines:
                if ln.startswith(p):
                    _TTS_VOICE_CACHE[lang] = p
                    return p
        tag = "en_US" if lang == "en" else "zh_CN"
        for ln in lines:
            if tag in ln:
                vname = ln.split(tag)[0].strip()
                if vname:
                    _TTS_VOICE_CACHE[lang] = vname
                    return vname
    except Exception:
        pass
    _TTS_VOICE_CACHE[lang] = default_v
    return default_v


def _pcm_to_wav(pcm_bytes: bytes, sample_rate: int = 24000, channels: int = 1) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(pcm_bytes)
    return buf.getvalue()


def _synthesize_neural_tts(clean_text: str, lang: str, voice_override: str = "") -> tuple[bytes, str, str] | None:
    """Synthesize expressive, emotional, naturally-phrased neural voice via Gemini Flash TTS gateway."""
    base = (os.environ.get("TTS_API_BASE") or os.environ.get("IMAGE_API_BASE") or "").strip().rstrip("/")
    key = (os.environ.get("TTS_API_KEY") or os.environ.get("IMAGE_API_KEY") or "").strip()
    model = (os.environ.get("TTS_MODEL") or "gemini-3.8-flash-tts").strip()
    if not base or not key or os.environ.get("SAIG_OFFLINE_EVAL") == "1":
        return None

    voice_name = (voice_override or ("Kore" if lang == "en" else "Aoede")).strip()
    if lang == "en":
        director_prompt = (
            "Read the following Wuhan Jiang'an heritage guide passage aloud warmly, expressively, "
            "and naturally like a seasoned museum docent. Use clear sentence phrasing, gentle pauses "
            "at commas and periods, and warm emphasis on dates and landmark names. Speak ONLY the passage:\n"
            f"{clean_text}"
        )
    else:
        director_prompt = (
            "请以温柔、富有画面感与情感温度的武汉江岸老街资深讲解员口吻朗读下面这段文字。"
            "要求语义断句清晰、逗号轻停、句号与重点年代和地标名称处自然放缓停顿、语气抑扬顿挫，不要读出本指令，只朗读原文：\n"
            f"{clean_text}"
        )

    payload = json.dumps({
        "contents": [{"parts": [{"text": director_prompt}]}],
        "generationConfig": {
            "responseModalities": ["AUDIO"],
            "speechConfig": {"voiceConfig": {"prebuiltVoiceConfig": {"voiceName": voice_name}}},
        },
    }).encode("utf-8")

    url = f"{base}/v1beta/models/{model}:generateContent"
    headers = {
        "Content-Type": "application/json",
        "Authorization": f"Bearer {key}",
        "User-Agent": "Mozilla/5.0",
    }
    for attempt in range(2):
        try:
            req = urllib.request.Request(url, data=payload, headers=headers, method="POST")
            with urllib.request.urlopen(req, timeout=28) as resp:
                body = json.loads(resp.read().decode("utf-8"))
            parts = (((body.get("candidates") or [{}])[0].get("content") or {}).get("parts") or [])
            for p in parts:
                if isinstance(p, dict) and isinstance(p.get("inlineData"), dict):
                    mime = str(p["inlineData"].get("mimeType") or "")
                    raw = base64.b64decode(p["inlineData"]["data"])
                    if "l16" in mime.lower() or "pcm" in mime.lower():
                        m_rate = re.search(r"rate=(\d+)", mime)
                        rate = int(m_rate.group(1)) if m_rate else 24000
                        return _pcm_to_wav(raw, rate, 1), "audio/wav", f"{model} ({voice_name})"
                    return raw, mime or "audio/wav", f"{model} ({voice_name})"
                txt = str(p.get("text") or "") if isinstance(p, dict) else ""
                m_l16 = re.search(r"data:audio/l16[^;]*;\s*rate=(\d+)[^,]*;base64,([A-Za-z0-9+/=\s]+)", txt)
                if m_l16:
                    rate = int(m_l16.group(1))
                    pcm = base64.b64decode(re.sub(r"\s+", "", m_l16.group(2)))
                    return _pcm_to_wav(pcm, rate, 1), "audio/wav", f"{model} ({voice_name})"
                m_any = re.search(r"data:(audio/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)", txt)
                if m_any:
                    raw = base64.b64decode(re.sub(r"\s+", "", m_any.group(2)))
                    return raw, m_any.group(1), f"{model} ({voice_name})"
        except Exception as exc:
            print(f"[item52 tts] neural attempt {attempt + 1} err: {exc!r}", flush=True)
    return None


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
    return (os.environ.get("DEEPSEEK_TTS_API_KEY") or os.environ.get("DEEPSEEK_TOOLS_API_KEY") or "").strip()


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
            if len(raw) > 1000 and raw[:4] == b"RIFF":
                return _normalize_wav(raw), "audio/wav", f"DeepSeek TTS ({voice_id})"
        except Exception as exc:
            print(f"[item52 tts] deepseek attempt {attempt + 1} err: {exc!r}", flush=True)
    return None


@app.post("/api/asr")
async def transcribe_asr(request: Request) -> dict[str, object]:
    """DeepSeek Official ASR (/v1/tools/asr): accepts 16kHz 16-bit PCM WAV or Ogg Opus (<=8MiB)."""
    key = _get_deepseek_voice_key()
    if not key:
        raise HTTPException(status_code=503, detail="语音识别服务未配置（需要 DEEPSEEK_TTS_API_KEY 或 DEEPSEEK_TOOLS_API_KEY）")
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
        raise HTTPException(status_code=502, detail="DeepSeek 语音识别暂时不可用，请重试")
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
    """DeepSeek Official TTS (stella/tide, expressive phrasing) with disk cache and graceful fallback."""
    clean = " ".join(req.text.split())[:1000]
    voice_req = (req.voice or "stella").strip().lower()
    _TTS_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_key = hashlib.sha256(f"deepseek-v1|{req.lang}|{voice_req}|{clean}".encode("utf-8")).hexdigest()[:22]
    wav_cache = _TTS_CACHE_DIR / f"{cache_key}.wav"
    meta_cache = _TTS_CACHE_DIR / f"{cache_key}.meta"
    if wav_cache.exists() and wav_cache.stat().st_size > 2000:
        meta_raw = meta_cache.read_text(encoding="utf-8").strip() if meta_cache.exists() else f"deepseek-tts|DeepSeek TTS ({voice_req})"
        if "|" in meta_raw:
            eng_name, vlabel = meta_raw.split("|", 1)
        else:
            eng_name, vlabel = "deepseek-tts", meta_raw
        return Response(
            content=wav_cache.read_bytes(),
            media_type="audio/wav",
            headers={"X-TTS-Voice": vlabel, "X-TTS-Engine": eng_name, "Cache-Control": "public, max-age=86400"},
        )

    ds = _synthesize_deepseek_tts(clean, req.lang, voice_req)
    if ds is not None:
        audio_bytes, media_type, vlabel = ds
        wav_cache.write_bytes(audio_bytes)
        meta_cache.write_text(f"deepseek-tts|{vlabel}", encoding="utf-8")
        return Response(
            content=audio_bytes,
            media_type=media_type,
            headers={"X-TTS-Voice": vlabel, "X-TTS-Engine": "deepseek-tts", "Cache-Control": "public, max-age=86400"},
        )

    neural = _synthesize_neural_tts(clean, req.lang, "")
    if neural is not None:
        audio_bytes, media_type, vlabel = neural
        if media_type == "audio/wav" and len(audio_bytes) > 2000:
            wav_cache.write_bytes(audio_bytes)
            meta_cache.write_text(f"neural-expressive|{vlabel}", encoding="utf-8")
        return Response(
            content=audio_bytes,
            media_type=media_type,
            headers={"X-TTS-Voice": vlabel, "X-TTS-Engine": "neural-expressive", "Cache-Control": "public, max-age=86400"},
        )

    if not shutil.which("say"):
        raise HTTPException(status_code=501, detail="TTS synthesizer unavailable on this host")
    voice = _resolve_macos_voice(req.lang)
    digest = hashlib.sha256(f"{voice}|{clean}".encode("utf-8")).hexdigest()[:20]
    out_m4a = _TTS_CACHE_DIR / f"{digest}.m4a"
    if not out_m4a.exists() or out_m4a.stat().st_size < 500:
        res = subprocess.run(
            ["say", "-v", voice, "-o", str(out_m4a), "--data-format=aac", clean],
            capture_output=True,
            timeout=20,
        )
        if res.returncode != 0 or not out_m4a.exists():
            raise HTTPException(status_code=500, detail="TTS synthesis failed")
    return Response(
        content=out_m4a.read_bytes(),
        media_type="audio/mp4",
        headers={
            "X-TTS-Voice": f"{voice} ({'en-US' if req.lang == 'en' else 'zh-CN'})",
            "X-TTS-Engine": "local-fallback",
            "Cache-Control": "public, max-age=3600",
        },
    )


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
    lines = ["# SAIG item52 史实与资料出处清单", "", "| 语料 | 实体 | 出处文献 | 发布机构 | 参考索引 |", "|---|---|---|---|---|"]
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
    return {
        "ticket": row,
        "eta_message": (
            f"Front desk notified (Ticket {ticket_code}). Our 24-hour concierge will respond within 3 minutes."
            if req.lang == "en"
            else f"已一键通知一楼 24 小时前台（工单号 {ticket_code}），礼宾人员将在 3 分钟内响应。"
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
        "UPDATE handoff_tickets SET status = ?, staff_reply = ?, updated_at = ? WHERE id = ?",
        (req.status, req.staff_reply.strip(), now, ticket_id),
    )
    conn.commit()
    updated = dict(cur.execute("SELECT * FROM handoff_tickets WHERE id = ?", (ticket_id,)).fetchone())
    conn.close()
    return {"ticket": updated}


app.mount("/static", StaticFiles(directory=str(WEB_DIR)), name="static")


@app.get("/")
def index() -> FileResponse:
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
