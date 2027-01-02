"""FastAPI backend for Bhagavad-gita As It Is Q&A (serves API + built React frontend)."""

from datetime import datetime
from functools import lru_cache
import hashlib
import json
import mimetypes
from pathlib import Path
import re
from zoneinfo import ZoneInfo

mimetypes.add_type("audio/mpeg", ".mpeg")

from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
import pymupdf
import uvicorn

import answer as rag
import search as retriever

BASE_DIR = Path(__file__).resolve().parent
PAGE_MAP_PATH = BASE_DIR / "data" / "page_map.json"
PRINTED_PAGES_PATH = BASE_DIR / "data" / "printed_pages.json"
TRANSLIT_PATH = BASE_DIR / "data" / "translit.json"
VERSES_PATH = BASE_DIR / "data" / "verses.jsonl"
FEEDBACK_PATH = BASE_DIR / "data" / "feedback.jsonl"
SHLOKA_CROPS_DIR = BASE_DIR / "data" / "shloka_crops"
FRONTEND_DIST = BASE_DIR / "frontend" / "dist"
KOLKATA_TZ = ZoneInfo("Asia/Kolkata")

CURATED_SHLOKAS = [
    (1, 1), (2, 7), (2, 13), (2, 14), (2, 20), (2, 22), (2, 27), (2, 47), (2, 62), (2, 63),
    (3, 21), (3, 27), (4, 7), (4, 8), (4, 34), (5, 18), (6, 5), (6, 26), (7, 7), (7, 14),
    (8, 5), (9, 22), (9, 26), (9, 34), (10, 8), (11, 32), (12, 13), (14, 26), (15, 15), (18, 66),
]

app = FastAPI(title="Bhagavad-gita As It Is — Q&A")

FRIENDLY_ERROR = rag.FRIENDLY_ERROR


@app.exception_handler(Exception)
async def _global_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
    """Never leak tracebacks, error codes, or vendor names to users."""
    rag._log_internal("server_error", f"{type(exc).__name__}: {exc}")
    return JSONResponse(
        status_code=500,
        content={"answer": FRIENDLY_ERROR},
    )


class ChatMessage(BaseModel):
    role: str
    content: str


class ChatRequest(BaseModel):
    question: str = Field(..., min_length=1)
    history: list[ChatMessage] = Field(default_factory=list)


class FeedbackRequest(BaseModel):
    question: str = ""
    answer: str = ""
    sources: list[str] = Field(default_factory=list)
    rating: str = Field(..., pattern="^(up|down)$")


def _display_krishna_wording(text: str) -> str:
    """Replace 'The Blessed Lord said:' / 'the Blessed Lord' for display only."""
    if not text:
        return text
    text = re.sub(r"\bThe Blessed Lord said:", "Krishna said:", text, flags=re.IGNORECASE)
    text = re.sub(r"\bthe Blessed Lord\b", "Krishna", text, flags=re.IGNORECASE)
    text = re.sub(r"\bBlessed Lord\b", "Krishna", text, flags=re.IGNORECASE)
    return text
@lru_cache(maxsize=1)
def _load_page_map() -> dict:
    return json.loads(PAGE_MAP_PATH.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _load_printed_pages() -> dict:
    if not PRINTED_PAGES_PATH.is_file():
        return {}
    return json.loads(PRINTED_PAGES_PATH.read_text(encoding="utf-8"))


@lru_cache(maxsize=1)
def _load_translit() -> dict:
    if not TRANSLIT_PATH.is_file():
        return {}
    return json.loads(TRANSLIT_PATH.read_text(encoding="utf-8"))


def _printed_page(pdf_page: int | None) -> str | None:
    if pdf_page is None:
        return None
    return _load_printed_pages().get(str(pdf_page))


@lru_cache(maxsize=1)
def _load_daily_verses() -> list[dict]:
    by_key = {}
    with VERSES_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            if rec.get("type") == "verse" and rec.get("translation"):
                by_key[(rec["chapter"], rec["verse_start"])] = rec
    curated = []
    for ch, vs in CURATED_SHLOKAS:
        rec = by_key.get((ch, vs))
        if rec and (SHLOKA_CROPS_DIR / f"{ch}_{vs}.png").is_file():
            curated.append({**rec, "crop_file": f"{ch}_{vs}.png"})
    return curated or list(by_key.values())


@lru_cache(maxsize=64)
def _render_scanned_page_png(pdf_path: str, pdf_page: int, dpi: int = 150) -> bytes:
    # Normalize any slash style for cross-platform safety
    norm = Path(*pdf_path.replace("\\", "/").split("/"))
    resolved = norm if norm.is_absolute() else BASE_DIR / norm
    with pymupdf.open(resolved) as doc:
        page = doc[pdf_page - 1]
        pix = page.get_pixmap(dpi=dpi)
        return pix.tobytes("png")


@app.on_event("startup")
def _warm_resources() -> None:
    """Preload search index/models and static JSON maps on server startup."""
    _load_page_map()
    _load_printed_pages()
    _load_daily_verses()
    retriever._load_resources()


@app.get("/api/shloka-of-the-day")
def shloka_of_the_day() -> dict:
    """Return one curated verse (Devanagari image, translation, full purport, page info)."""
    verses = _load_daily_verses()
    if not verses:
        raise HTTPException(status_code=404, detail="No verses available")
    today_ist = datetime.now(KOLKATA_TZ).date().isoformat()
    digest = hashlib.sha256(today_ist.encode("utf-8")).hexdigest()
    rec = verses[int(digest, 16) % len(verses)]
    ch = rec["chapter"]
    vs, ve = rec["verse_start"], rec["verse_end"]
    label = f"BG {ch}.{vs}" if vs == ve else f"BG {ch}.{vs}–{ve}"
    crop_file = rec.get("crop_file")
    ps, pe = rec.get("pdf_page_start"), rec.get("pdf_page_end")
    return {
        "date_ist": today_ist,
        "chapter": ch,
        "verse_start": vs,
        "verse_end": ve,
        "label": label,
        "translation": _display_krishna_wording(rec["translation"]),
        "purport": _display_krishna_wording(rec.get("purport", "")),
        "sanskrit_image": f"/shlokas/{crop_file}" if crop_file else None,
        "pdf_page_start": ps,
        "pdf_page_end": pe,
        "printed_page_start": _printed_page(ps),
        "printed_page_end": _printed_page(pe),
    }


@app.post("/api/chat")
def chat(req: ChatRequest) -> dict:
    """Answer a Gita question using answer.py without exposing API details, errors, or model names."""
    question = req.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question cannot be empty.")
    try:
        history = [{"role": m.role, "content": m.content} for m in req.history]
        out = rag.answer_question(question, history=history)
        translit_map = _load_translit()
        sources = []
        for src in out.get("sources", []):
            ch = src.get("chapter")
            vs = src.get("verse_start")
            ve = src.get("verse_end")
            tl_key = f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"
            crop_file = translit_map.get(tl_key, {}).get("crop_file")
            if not crop_file and ch is not None and vs is not None and (SHLOKA_CROPS_DIR / f"{ch}_{vs}.png").is_file():
                crop_file = f"/shlokas/{ch}_{vs}.png"
            sources.append({
                **src,
                "translation": _display_krishna_wording(src.get("translation", "")),
                "purport_excerpt": _display_krishna_wording(src.get("purport_excerpt", "")),
                "printed_page_start": _printed_page(src.get("pdf_page_start")),
                "printed_page_end": _printed_page(src.get("pdf_page_end")),
                "sanskrit_image": crop_file,
            })
        verse_detail = out.get("verse_detail")
        if verse_detail:
            verse_detail = {
                **verse_detail,
                "translation": _display_krishna_wording(verse_detail.get("translation", "")),
                "purport": _display_krishna_wording(verse_detail.get("purport", "")),
            }
        ans = _display_krishna_wording(out.get("answer", "")).strip() or FRIENDLY_ERROR
        return {
            "question": out.get("question", question),
            "route": out.get("route"),
            "answer": ans,
            "sources": sources,
            "verse_detail": verse_detail,
            "retrieval_mode": out.get("retrieval_mode"),
        }
    except Exception as exc:
        rag._log_internal("/api/chat", f"{type(exc).__name__}: {exc}")
        return {
            "question": question,
            "route": "error",
            "answer": FRIENDLY_ERROR,
            "sources": [],
            "verse_detail": None,
            "retrieval_mode": "error",
        }


@lru_cache(maxsize=1)
def _load_all_verses() -> list[dict]:
    verses = []
    with VERSES_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            if rec.get("type") == "verse":
                verses.append(rec)
    return verses


@app.get("/api/verse/{chapter}/{verse}")
def read_verse(chapter: int, verse: int) -> dict:
    """Return a verse's translation, purport, and page range directly from verses.jsonl (no Gemini)."""
    for rec in _load_all_verses():
        if rec["chapter"] == chapter and rec["verse_start"] <= verse <= rec["verse_end"]:
            vs, ve = rec["verse_start"], rec["verse_end"]
            label = f"BG {chapter}.{vs}" if vs == ve else f"BG {chapter}.{vs}–{ve}"
            ps, pe = rec["pdf_page_start"], rec["pdf_page_end"]
            tl_key = f"{chapter}.{vs}" if vs == ve else f"{chapter}.{vs}-{ve}"
            tl = _load_translit().get(tl_key, {})
            crop_file = tl.get("crop_file")
            if not crop_file and (SHLOKA_CROPS_DIR / f"{chapter}_{vs}.png").is_file():
                crop_file = f"/shlokas/{chapter}_{vs}.png"
            return {
                "chapter": chapter,
                "verse_start": vs,
                "verse_end": ve,
                "label": label,
                "translation": _display_krishna_wording(rec.get("translation", "")),
                "purport": _display_krishna_wording(rec.get("purport", "")),
                "sanskrit_image": crop_file,
                "crop_status": tl.get("crop_status", "ok" if crop_file else "missing"),
                "transliteration": tl.get("transliteration", ""),
                "transliteration_status": tl.get("transliteration_status", "missing"),
                "word_for_word": tl.get("word_for_word", ""),
                "word_for_word_status": tl.get("word_for_word_status", "missing"),
                "pdf_page_start": ps,
                "pdf_page_end": pe,
                "printed_page_start": _printed_page(ps),
                "printed_page_end": _printed_page(pe),
            }
    raise HTTPException(status_code=404, detail=f"Verse {chapter}.{verse} not found")


@app.post("/api/feedback")
def save_feedback(req: FeedbackRequest) -> dict:
    """Append thumbs-up / thumbs-down answer feedback to data/feedback.jsonl."""
    FEEDBACK_PATH.parent.mkdir(parents=True, exist_ok=True)
    record = {
        "timestamp": datetime.now(KOLKATA_TZ).isoformat(timespec="seconds"),
        "rating": req.rating,
        "question": req.question,
        "answer": req.answer,
        "sources": req.sources,
    }
    with FEEDBACK_PATH.open("a", encoding="utf-8", newline="\n") as f:
        f.write(json.dumps(record, ensure_ascii=False) + "\n")
    return {"status": "ok"}


@app.get("/api/page/{cont_page}/info")
def scanned_page_info(cont_page: int) -> dict:
    """Return metadata for a scanned page listed in data/page_map.json."""
    page_map = _load_page_map()
    entry = page_map.get(str(cont_page))
    if not entry:
        raise HTTPException(status_code=404, detail=f"Page {cont_page} is not listed in page_map.json")
    return {
        "page": cont_page,
        "printed_page": _printed_page(cont_page),
        "has_prev": str(cont_page - 1) in page_map,
        "has_next": str(cont_page + 1) in page_map,
    }


@app.get("/api/page/{cont_page}")
def scanned_page_image(cont_page: int) -> Response:
    """Render and return PNG bytes for a scanned page listed in data/page_map.json."""
    page_map = _load_page_map()
    entry = page_map.get(str(cont_page))
    if not entry:
        raise HTTPException(status_code=404, detail=f"Page {cont_page} is not listed in page_map.json")
    png_bytes = _render_scanned_page_png(entry["pdf"], entry["pdf_page"])
    return Response(content=png_bytes, media_type="image/png")


if (FRONTEND_DIST / "assets").is_dir():
    app.mount("/assets", StaticFiles(directory=str(FRONTEND_DIST / "assets")), name="assets")
if SHLOKA_CROPS_DIR.is_dir():
    app.mount("/shlokas", StaticFiles(directory=str(SHLOKA_CROPS_DIR)), name="shlokas")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    """Serve the built React SPA (or 404 for unknown /api paths)."""
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")
    index_file = FRONTEND_DIST / "index.html"
    if index_file.is_file():
        return FileResponse(index_file)
    raise HTTPException(
        status_code=503,
        detail="Frontend build not found. Run 'cd frontend && npm install && npm run build'.",
    )


if __name__ == "__main__":
    uvicorn.run("server:app", host="0.0.0.0", port=8000)
