"""Grounded Bhagavad-gita Q&A using search.py + google-genai (GEMINI_MODEL from .env)."""

import argparse
import os
from pathlib import Path
import re
import time

from dotenv import load_dotenv
from google import genai
from google.genai import types

import search as retriever

TEMPERATURE = 0.2
MAX_RETRIES = 4
BASE_BACKOFF_S = 2.0

_CITE_RE = re.compile(r"\bBG\s+(\d{1,2})\.(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?\b", re.IGNORECASE)
_CURLY_QUOTE_RE = re.compile(r"“([^”\n]+)”")
_HYPHEN_BREAK_RE = re.compile(r"([A-Za-z]+)-\s+([a-z]+)")

_REWRITE_SYSTEM = (
    "You are a search-query rewriter for a Bhagavad-gita As It Is retrieval system.\n"
    "Your ONLY job is to output a single standalone search question. Never answer the question, "
    "never explain, never apologize, and never refuse — even for off-topic questions like sports, "
    "news, math, or cooking.\n"
    "Rules:\n"
    "1. If the latest question is a follow-up referencing earlier turns (e.g. 'explain that more', "
    "'tell me more', 'why?', 'give an example'), rewrite it into a standalone natural-language "
    "question capturing the topic being discussed.\n"
    "2. Do NOT add verse numbers (like 'BG 2.47') unless the user explicitly wrote them in the latest question.\n"
    "3. If the latest question is unrelated to the previous turns, output it EXACTLY as written.\n"
    "4. When the question is about the Bhagavad-gita or life philosophy, you may briefly add likely "
    "book terms in parentheses (e.g. work -> action / prescribed duty, job -> occupation, guru -> spiritual master, "
    "protects -> preserves). Do NOT do this for unrelated/off-topic questions.\n"
    "5. Output ONLY the search question on one line."
)

_ANSWER_SYSTEM = (
    "You are a faithful assistant answering questions strictly from the provided excerpts "
    "of Bhagavad-gita As It Is (by A.C. Bhaktivedanta Swami Prabhupada).\n"
    "Strict rules:\n"
    "1. Answer ONLY using the provided passages. Never use outside knowledge.\n"
    "2. Cite every point as (BG chapter.verse) — or (BG chapter.start-end) for grouped verses.\n"
    "3. Only cite verses that appear in the provided passages. Never invent verses or quotations.\n"
    "4. Explain clearly in simple, everyday words. Do NOT copy-paste whole purports.\n"
    "5. Clearly separate **Verse Translation** from **Srila Prabhupada's Purport**. Bold only a few key phrases across the answer so it stays clean and easy to read.\n"
    "6. Use only SHORT verbatim quotes (a brief phrase or single sentence at most) copied EXACTLY "
    "from the provided [TRANSLATION] or [PURPORT] text inside double quotes.\n"
    "7. For follow-up questions like \"explain that more\", deepen the explanation in your own simple "
    "words using the retrieved verses and purports (including related verses if relevant), with only "
    "short supporting quotes.\n"
    "8. If the provided passages do not answer the question (for example, off-topic questions), "
    "reply strictly with: \"The retrieved passages from Bhagavad-gita As It Is do not answer this question.\" "
    "and do not answer from general knowledge."
)

OFF_TOPIC_REPLY = (
    "Hare Krishna! I can answer questions only about the Bhagavad-gita As It Is. "
    "Please ask me something about the Gita."
)

_TOPIC_CLASSIFIER_SYSTEM = (
    "You are a topic classifier for a Bhagavad-gita As It Is Q&A assistant.\n"
    "Decide whether the user's latest question is ON_TOPIC or OFF_TOPIC.\n"
    "ON_TOPIC includes:\n"
    "- Anything about the Bhagavad-gita, Krishna, Arjuna, Kurukshetra, Srila Prabhupada, Vedic/spiritual teachings, karma, dharma, bhakti, yoga, soul, reincarnation, meditation, or liberation.\n"
    "- Life, emotional, ethical, or philosophical questions that the Gita addresses (such as anger, fear, grief, anxiety, stress, duty, work, attachment, love, devotion, purpose, mind control, peace).\n"
    "- Follow-up questions referencing the conversation history (e.g., 'explain that more', 'tell me more', 'why?', 'give an example', 'what does that mean?') when the history is about the Gita or its teachings.\n"
    "OFF_TOPIC includes:\n"
    "- Sports, news, politics, current events, entertainment, movies, coding, math, science trivia, recipes, weather, or any mundane topic unrelated to the Bhagavad-gita or life philosophy (e.g. 'Who won IPL 2026?').\n"
    "Reply with ONLY one word: ON_TOPIC or OFF_TOPIC."
)

_CLIENT_CACHE: dict = {}


def _get_client_and_model() -> tuple[genai.Client, str]:
    load_dotenv(Path(__file__).resolve().parent / ".env")
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    model = os.getenv("GEMINI_MODEL", "").strip()
    if not api_key:
        raise RuntimeError("GEMINI_API_KEY is not set in .env")
    if not model:
        raise RuntimeError("GEMINI_MODEL is not set in .env")
    if _CLIENT_CACHE.get("api_key") != api_key:
        _CLIENT_CACHE["client"] = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=30000),
        )
        _CLIENT_CACHE["api_key"] = api_key
    _CLIENT_CACHE["model"] = model
    return _CLIENT_CACHE["client"], model


def _is_retryable_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(
        token in msg
        for token in (
            "429",
            "503",
            "500",
            "504",
            "RESOURCE_EXHAUSTED",
            "RATE_LIMIT",
            "RATE LIMIT",
            "QUOTA",
            "UNAVAILABLE",
            "DEADLINE_EXCEEDED",
            "HIGH DEMAND",
        )
    )


def _call_gemini(
    contents: str,
    system_instruction: str,
    temperature: float = TEMPERATURE,
) -> str:
    client, model = _get_client_and_model()
    api_key = _CLIENT_CACHE.get("api_key", "")
    last_err: Exception | None = None
    for attempt in range(1, MAX_RETRIES + 1):
        try:
            resp = client.models.generate_content(
                model=model,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=system_instruction,
                    temperature=temperature,
                ),
            )
            return (resp.text or "").strip()
        except Exception as exc:
            last_err = exc
            safe_msg = str(exc).replace(api_key, "[REDACTED]") if api_key else str(exc)
            if attempt < MAX_RETRIES and _is_retryable_error(exc):
                delay = BASE_BACKOFF_S * (2 ** (attempt - 1))
                print(
                    f"[Gemini retry {attempt}/{MAX_RETRIES - 1}] "
                    f"{type(exc).__name__}: {safe_msg[:180]} — waiting {delay:.1f}s"
                )
                time.sleep(delay)
                continue
            raise RuntimeError(f"Gemini API error ({type(exc).__name__}): {safe_msg}") from None
    raise RuntimeError(f"Gemini API failed after retries: {last_err}")


def _format_history(history: list[dict] | None, max_turns: int = 4) -> str:
    if not history:
        return ""
    lines = []
    for msg in history[-max_turns * 2 :]:
        role = msg.get("role", "user").capitalize()
        content = msg.get("content", "").strip()
        if content:
            if role == "Assistant" and len(content) > 600:
                content = content[:600] + "..."
            lines.append(f"{role}: {content}")
    return "\n".join(lines)


def _looks_like_refusal_or_answer(text: str) -> bool:
    low = text.lower().strip()
    if not low or len(low) > 260 or "\n" in text.strip():
        return True
    bad_phrases = (
        "provided context",
        "context is limited",
        "please ask a question",
        "i cannot",
        "i can't",
        "sorry",
        "as an ai",
        "do not answer",
        "does not answer",
        "outside the scope",
        "only answer questions",
    )
    return any(p in low for p in bad_phrases)


def rewrite_query(question: str, history: list[dict] | None = None) -> str:
    """Rewrite follow-ups into a standalone search question; never return an answer or refusal."""
    if retriever.parse_verse_ref(question) is not None and not history:
        return question
    hist_text = _format_history(history)
    if hist_text:
        prompt = f"Conversation history:\n{hist_text}\n\nLatest question: {question}\n\nRewritten search question:"
    else:
        prompt = f"Question: {question}\n\nRewritten search question:"
    try:
        rewritten = _call_gemini(prompt, system_instruction=_REWRITE_SYSTEM, temperature=0.0)
    except RuntimeError:
        return question
    cleaned = rewritten.strip().strip('"').strip("'")
    if _looks_like_refusal_or_answer(cleaned):
        return question
    return cleaned


def _build_context(retrieved: dict) -> str:
    blocks = []
    for v in retrieved.get("verses", []):
        hdr = f"=== BG {v['label']} (PDF pages {v['pdf_page_start']}-{v['pdf_page_end']}) ==="
        lines = [hdr, f"[TRANSLATION]\n{v['translation']}"]
        if v.get("purport_chunks"):
            purp = "\n\n".join(v["purport_chunks"])
            lines.append(f"[PURPORT]\n{purp}")
        else:
            lines.append("[PURPORT]\n(No purport for this verse in the book.)")
        blocks.append("\n".join(lines))
    return "\n\n".join(blocks)


def _norm_for_quote_check(text: str) -> str:
    """Normalize whitespace, markdown bold markers, smart quotes, and hyphens for matching."""
    t = text.replace("**", "").replace("__", "").replace("*", "")
    t = _HYPHEN_BREAK_RE.sub(r"\1\2", t)
    t = t.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    t = t.replace("—", "-").replace("–", "-")
    t = re.sub(r"\s+", " ", t).strip().lower()
    t = re.sub(r"[^a-z0-9\s]", "", t)
    return re.sub(r"\s+", " ", t).strip()


def verify_citations(answer_text: str, retrieved_verses: list[dict]) -> tuple[list[dict], list[str]]:
    """Verify every cited BG verse was retrieved; attach verbatim translation from verses.jsonl."""
    res = retriever._load_resources()
    verse_by_key = res["verse_by_key"]

    allowed_ranges = [
        (v["chapter"], v["verse_start"], v["verse_end"])
        for v in retrieved_verses
    ]
    verified_keys: list[tuple[int, int, int]] = []
    seen_keys: set[tuple[int, int, int]] = set()
    unverified: list[str] = []

    for m in _CITE_RE.finditer(answer_text):
        ch = int(m.group(1))
        vs = int(m.group(2))
        ve = int(m.group(3)) if m.group(3) else vs
        cite_str = f"BG {ch}.{vs}" if vs == ve else f"BG {ch}.{vs}-{ve}"

        matched_key = None
        for rch, rvs, rve in allowed_ranges:
            if rch == ch and rvs <= vs and ve <= rve:
                matched_key = (rch, rvs, rve)
                break

        if matched_key is None:
            if cite_str not in unverified:
                unverified.append(cite_str)
        elif matched_key not in seen_keys:
            seen_keys.add(matched_key)
            verified_keys.append(matched_key)

    quoted_verses = []
    for key in verified_keys:
        rec = verse_by_key[key]
        ch, vs, ve = key
        quoted_verses.append({
            "label": f"BG {ch}.{vs}" if vs == ve else f"BG {ch}.{vs}-{ve}",
            "pdf_page_start": rec["pdf_page_start"],
            "pdf_page_end": rec["pdf_page_end"],
            "translation": rec["translation"],
        })
    return quoted_verses, unverified


def _extract_quoted_phrases(text: str) -> list[str]:
    """Extract genuine quoted spans per line without pairing across separate quotes."""
    phrases: list[str] = []
    for line in text.splitlines():
        for m in _CURLY_QUOTE_RE.finditer(line):
            phrases.append(m.group(1).strip())
        # Pair straight ASCII double quotes strictly left-to-right within each line
        positions = [i for i, ch in enumerate(line) if ch == '"']
        for i in range(0, len(positions) - 1, 2):
            span = line[positions[i] + 1 : positions[i + 1]].strip()
            if span:
                phrases.append(span)
    return phrases


def verify_quotes(answer_text: str, retrieved_verses: list[dict]) -> list[str]:
    """Check every quoted phrase appears in the retrieved text; return unmatched quotes."""
    corpus_parts = []
    for v in retrieved_verses:
        corpus_parts.append(v.get("translation", ""))
        corpus_parts.extend(v.get("purport_chunks", []))
    norm_corpus = _norm_for_quote_check(" \n ".join(corpus_parts))

    # Do not flag our own standard refusal sentence
    ignore_norm = _norm_for_quote_check(
        "The retrieved passages from Bhagavad-gita As It Is do not answer this question."
    )

    unmatched: list[str] = []
    for raw_quote in _extract_quoted_phrases(answer_text):
        if len(raw_quote) < 12:
            continue
        if _norm_for_quote_check(raw_quote) == ignore_norm:
            continue
        # Handle ellipses by verifying each substantive segment
        segments = re.split(r"\.\.\.|…", raw_quote)
        ok = True
        checked_any = False
        for seg in segments:
            norm_seg = _norm_for_quote_check(seg)
            if len(norm_seg.split()) < 3:
                continue
            checked_any = True
            if norm_seg not in norm_corpus:
                ok = False
                break
        if checked_any and not ok and raw_quote not in unmatched:
            unmatched.append(raw_quote)
    return unmatched


def _build_sources(retrieved: dict) -> list[dict]:
    sources = []
    for v in retrieved.get("verses", []):
        excerpt = ""
        if v.get("purport_chunks"):
            full_p = v["purport_chunks"][0]
            excerpt = full_p if len(full_p) <= 450 else full_p[:450].rsplit(" ", 1)[0] + "..."
        sources.append({
            "label": f"BG {v['label']}",
            "chapter": v["chapter"],
            "verse_start": v["verse_start"],
            "verse_end": v["verse_end"],
            "pdf_page_start": v["pdf_page_start"],
            "pdf_page_end": v["pdf_page_end"],
            "translation": v["translation"],
            "purport_excerpt": excerpt,
            "signals": v.get("signals", []),
            "rerank_score": v.get("rerank_score"),
        })
    return sources


def is_on_topic(question: str, history: list[dict] | None = None) -> bool:
    """Return True if the question is about Bhagavad-gita, its life teachings, or a follow-up."""
    if retriever.parse_verse_ref(question) is not None:
        return True
    hist_text = _format_history(history)
    if hist_text:
        prompt = f"Conversation history:\n{hist_text}\n\nLatest question: {question}\n\nClassification:"
    else:
        prompt = f"Latest question: {question}\n\nClassification:"
    try:
        label = _call_gemini(prompt, system_instruction=_TOPIC_CLASSIFIER_SYSTEM, temperature=0.0)
    except RuntimeError:
        # On transient API errors, let answer_question's main try/except surface the error cleanly
        return True
    return "OFF_TOPIC" not in label.upper()


def answer_question(
    question: str,
    history: list[dict] | None = None,
) -> dict:
    """End-to-end grounded RAG: topic check -> rewrite -> hybrid/direct retrieve -> generate -> verify."""
    if not is_on_topic(question, history=history):
        return {
            "question": question,
            "rewritten_query": None,
            "answer": OFF_TOPIC_REPLY,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "off_topic",
            "error": None,
            "is_busy": False,
        }

    user_ref = retriever.parse_verse_ref(question)
    rewritten = rewrite_query(question, history=history)
    # Only use direct verse lookup when the USER explicitly named a verse reference
    if user_ref is not None:
        retrieved = retriever.search(question, force_hybrid=False)
    else:
        retrieved = retriever.search(rewritten, force_hybrid=True)

    retrieved_verses = retrieved.get("verses", [])
    context = _build_context(retrieved)

    hist_text = _format_history(history)
    prompt_parts = []
    if hist_text:
        prompt_parts.append(f"Conversation history:\n{hist_text}")
    prompt_parts.append(f"Retrieved passages:\n{context}")
    prompt_parts.append(f"User question: {question}")
    prompt = "\n\n".join(prompt_parts)

    is_busy = False
    try:
        answer_text = _call_gemini(prompt, system_instruction=_ANSWER_SYSTEM, temperature=TEMPERATURE)
        api_error = None
    except RuntimeError as exc:
        api_error = str(exc)
        is_busy = _is_retryable_error(exc)
        if is_busy:
            answer_text = (
                "Gemini is temporarily busy or rate-limited right now. "
                "Please wait a few seconds and try your question again."
            )
        else:
            answer_text = (
                "I could not reach the Gemini model right now. "
                f"Please try again shortly.\n\nDetails: {exc}"
            )

    quoted_verses, unverified = verify_citations(answer_text, retrieved_verses)
    unverified_quotes = [] if api_error else verify_quotes(answer_text, retrieved_verses)

    warnings = []
    if unverified:
        warnings.append(
            "Unverified citations (not in retrieved passages): " + ", ".join(unverified)
        )
    if unverified_quotes:
        short_list = "; ".join(f'"{q[:80]}..."' if len(q) > 80 else f'"{q}"' for q in unverified_quotes)
        warnings.append(
            "Quote check warning (not found verbatim in retrieved passages): " + short_list
        )
    if warnings:
        answer_text += "\n\n[" + " | ".join(warnings) + "]"

    return {
        "question": question,
        "rewritten_query": rewritten,
        "answer": answer_text,
        "retrieved_verses": [v["label"] for v in retrieved_verses],
        "sources": _build_sources(retrieved),
        "quoted_verses": quoted_verses,
        "unverified_citations": unverified,
        "unverified_quotes": unverified_quotes,
        "retrieval_mode": retrieved.get("mode"),
        "error": api_error,
        "is_busy": is_busy,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Ask a grounded question over Bhagavad-gita As It Is")
    parser.add_argument("question", type=str, help="Question to ask")
    args = parser.parse_args()
    out = answer_question(args.question)
    print(f"Rewritten query: {out['rewritten_query']}")
    print(f"Retrieval mode : {out['retrieval_mode']}")
    print(f"Retrieved      : {out['retrieved_verses']}")
    print(f"\n{out['answer']}")
    if out["unverified_citations"]:
        print(f"\nWARNING — unverified citations: {out['unverified_citations']}")
    if out["unverified_quotes"]:
        print(f"\nWARNING — unverified quotes: {out['unverified_quotes']}")
    return 1 if out["error"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
