"""Grounded Bhagavad-gita Q&A with question router, Sanskrit matcher, verse details, and book facts."""

import argparse
import difflib
import json
import os
from pathlib import Path
import re
import time
import unicodedata

from dotenv import load_dotenv
from google import genai
from google.genai import types

import search as retriever

BASE_DIR = Path(__file__).resolve().parent
BOOK_INFO_PATH = BASE_DIR / "data" / "book_info.json"
TRANSLIT_PATH = BASE_DIR / "data" / "translit.json"
PRINTED_PAGES_PATH = BASE_DIR / "data" / "printed_pages.json"

TEMPERATURE = 0.2
RATE_LIMIT_COOLDOWN_S = 60.0

FRIENDLY_ERROR = (
    "Hare Krishna! I am unable to answer right now. Please try again after some time."
)

IDENTITY_REPLY = (
    "Hare Krishna! I am Gita Sarathi, an AI assistant built on Bhagavad-gita As It Is."
)

UNRELATED_REPLY = (
    "Hare Krishna! I am built only on Bhagavad-gita As It Is, "
    "so I can answer only questions about it."
)

_CITE_RE = re.compile(r"\bBG\s+(\d{1,2})\.(\d{1,2})(?:\s*[-–—]\s*(\d{1,2}))?\b", re.IGNORECASE)
_CURLY_QUOTE_RE = re.compile(r"“([^”\n]+)”")
_HYPHEN_BREAK_RE = re.compile(r"([A-Za-z]+)-\s+([a-z]+)")

_ROUTER_SYSTEM = (
    "You classify user questions for a Bhagavad-gita As It Is chatbot into exactly ONE letter.\n"
    "Use the conversation history to resolve follow-ups (like 'explain that more', 'give its sanskrit', 'what do those words mean?').\n"
    "Categories:\n"
    "a = asking for a specific verse by number OR quoting a Sanskrit line\n"
    "b = book metadata/facts: chapter names/titles, how many chapters or verses, list of chapters, who speaks in the Gita\n"
    "c = question about the Gita's teachings, philosophy, story (including Kurukshetra war, Mahabharata, Pandavas, Kauravas, Krishna, Arjuna, life problems/advice, or follow-ups to a Gita answer)\n"
    "d = unrelated to Bhagavad-gita As It Is (e.g., IPL/cricket/sports, biology like mitochondria, modern news/politics, movies, recipes, coding, weather, math)\n"
    "Judge the overall MEANING, not single words (e.g., 'Who won IPL 2026?' is d; 'Who won the Kurukshetra war?' is c; 'What is mitochondria?' is d).\n"
    "Output ONLY one lowercase letter: a, b, c, or d."
)

_REWRITE_SYSTEM = (
    "You are a search-query rewriter for a Bhagavad-gita As It Is retrieval system.\n"
    "Your ONLY job is to output a single standalone search question. Never answer the question, "
    "never explain, never apologize, and never refuse.\n"
    "Rules:\n"
    "1. If the latest question is a follow-up referencing earlier turns (e.g. 'explain that more', "
    "'tell me more', 'why?', 'give an example'), rewrite it into a standalone natural-language "
    "question capturing the topic being discussed.\n"
    "2. Do NOT add verse numbers (like 'BG 2.47') unless the user explicitly wrote them in the latest question.\n"
    "3. When helpful, briefly add likely book terms in parentheses (e.g. work -> action / prescribed duty, "
    "job -> occupation, guru -> spiritual master, protects -> preserves).\n"
    "4. Output ONLY the search question on one line."
)

_ANSWER_SYSTEM = (
    "You are a faithful assistant answering questions strictly from the provided excerpts "
    "of Bhagavad-gita As It Is (by A.C. Bhaktivedanta Swami Prabhupada).\n"
    "Strict rules:\n"
    "1. Answer ONLY using the provided passages. Never use outside knowledge.\n"
    "2. Cite every point as (BG chapter.verse) — or (BG chapter.start-end) for grouped verses.\n"
    "3. Only cite verses that appear in the provided passages. Never invent verses, Sanskrit, or quotations.\n"
    "4. Explain clearly in simple, everyday words. Do NOT copy-paste whole purports.\n"
    "5. Clearly separate **Verse Translation** from **Srila Prabhupada's Purport**.\n"
    "6. Use only SHORT verbatim quotes (a brief phrase or single sentence at most) copied EXACTLY "
    "from the provided [TRANSLATION] or [PURPORT] text inside double quotes.\n"
    "7. For follow-up questions like \"explain that more\", deepen the explanation in your own simple "
    "words using the retrieved verses and purports (including related verses if relevant), with only "
    "short supporting quotes.\n"
    "8. If the provided passages do not answer this question, say clearly: "
    "\"The retrieved passages from Bhagavad-gita As It Is do not directly answer this question.\" "
    "and do not answer from general knowledge.\n"
    "9. Never mention any AI company, vendor, API, or model name. If asked who powers or made you, "
    "say only that you are Gita Sarathi, an AI assistant built on Bhagavad-gita As It Is. "
    "Never claim to be a human."
)

_CLIENT_CACHE: dict = {}
_DATA_CACHE: dict = {}
_MODEL_COOLDOWN_UNTIL: dict[str, float] = {}


_QUERY_FILLER_WORDS = {
    "a", "an", "and", "or", "but", "the", "is", "are", "was", "were", "be", "been",
    "what", "who", "when", "where", "why", "how", "which", "does", "do", "did",
    "can", "could", "should", "would", "will", "about", "with", "from", "for", "of",
    "in", "on", "at", "to", "by", "into", "onto", "as", "if", "that", "this", "these",
    "those", "it", "its", "have", "has", "had", "chapter", "chapters", "verse", "verses",
    "shloka", "shlokas", "sloka", "slokas", "line", "lines", "meaning", "meanings",
    "mean", "means", "explain", "explained", "explanation", "tell", "show", "give",
    "find", "read", "translate", "translation", "purport", "commentary", "sanskrit",
    "english", "letter", "letters", "roman", "transliteration", "word", "words",
    "please", "gita", "bhagavad", "bg", "book", "many", "there", "here", "more",
    "full", "whole", "your", "my", "our", "their", "you", "me", "i", "we", "they",
    "he", "she", "say", "says", "said", "quote", "quoted", "check", "look", "up",
    "search", "also", "only", "just", "like", "called", "named", "does", "really",
}


def _trigrams(s: str) -> set[str]:
    if len(s) < 3:
        return {s} if s else set()
    return {s[i : i + 3] for i in range(len(s) - 2)}


def _wfw_headwords(wfw: str) -> str:
    """Extract only the Sanskrit headwords before em-dashes in word-for-word text (fallback)."""
    if not wfw:
        return ""
    heads = []
    for chunk in wfw.split(";"):
        if "—" in chunk:
            heads.append(chunk.split("—", 1)[0].strip())
        elif "–" in chunk:
            heads.append(chunk.split("–", 1)[0].strip())
    return " ".join(heads)


def _load_aux_data() -> dict:
    if _DATA_CACHE:
        return _DATA_CACHE
    book_info = json.loads(BOOK_INFO_PATH.read_text(encoding="utf-8")) if BOOK_INFO_PATH.is_file() else {}
    translit = json.loads(TRANSLIT_PATH.read_text(encoding="utf-8")) if TRANSLIT_PATH.is_file() else {}
    printed_pages = json.loads(PRINTED_PAGES_PATH.read_text(encoding="utf-8")) if PRINTED_PAGES_PATH.is_file() else {}

    # Precompute space/hyphen-stripped phonetic canonical form for every verse
    translit_index = []
    for key, info in translit.items():
        tl = (info.get("transliteration") or "").strip()
        tl_status = info.get("transliteration_status", "missing")
        canon_full = canonical_sanskrit(tl) if tl else ""
        # Use word-for-word Sanskrit headwords too if transliteration is missing or doubtful
        canon_wfw = ""
        if tl_status != "ok" or len(canon_full) < 20:
            canon_wfw = canonical_sanskrit(_wfw_headwords(info.get("word_for_word", "")))
        if not canon_full and not canon_wfw:
            continue
        entries = []
        if canon_full:
            entries.append((canon_full, _trigrams(canon_full)))
        if canon_wfw:
            entries.append((canon_wfw, _trigrams(canon_wfw)))
        translit_index.append((key, info, entries))

    _DATA_CACHE.update({
        "book_info": book_info,
        "translit": translit,
        "translit_index": translit_index,
        "printed_pages": printed_pages,
    })
    return _DATA_CACHE


def _printed_page(pdf_page: int | None) -> str | None:
    if pdf_page is None:
        return None
    return _load_aux_data()["printed_pages"].get(str(pdf_page))


def canonical_sanskrit(text: str) -> str:
    """Fold diacritics, ignore spaces/hyphens/punctuation, and tolerate spelling mistakes."""
    decomposed = unicodedata.normalize("NFKD", text)
    s = "".join(ch for ch in decomposed if not unicodedata.combining(ch)).lower()
    # Ignore ALL spaces, hyphens, and punctuation when comparing
    s = re.sub(r"[^a-z0-9]", "", s)
    # Remove common aspirated/sibilant/glide/vowel ambiguities
    s = s.replace("w", "v")
    s = s.replace("sh", "s")
    s = s.replace("ch", "c")
    s = re.sub(r"([kgcjtdpb])h", r"\1", s)  # dh->d, th->t, bh->b, kh->k, etc.
    s = s.replace("ee", "i").replace("oo", "u").replace("aa", "a")
    s = s.replace("ri", "r").replace("m", "n")
    s = re.sub(r"(.)\1+", r"\1", s)  # collapse accidental double letters
    return s


def _extract_sanskrit_candidates(query: str) -> list[tuple[str, str]]:
    """Extract candidate (raw_span, canonical_str) phrases, tolerating extra English words."""
    candidates: list[tuple[str, str]] = []
    seen_canon: set[str] = set()

    def _add(raw_span: str, require_multi_or_long: bool = True) -> None:
        raw_span = raw_span.strip()
        if not raw_span:
            return
        tokens = re.findall(r"[^\W\d_]+", raw_span, re.UNICODE)
        if not tokens:
            return
        canon = canonical_sanskrit(raw_span)
        if len(canon) < 10:
            return
        if require_multi_or_long and len(tokens) == 1 and len(canon) < 14:
            return
        if canon not in seen_canon:
            seen_canon.add(canon)
            candidates.append((raw_span, canon))

    # 1. Explicit quoted spans (if any)
    for m in re.finditer(r'["“\']([^"”\'\n]{8,})["”\']', query):
        _add(m.group(1), require_multi_or_long=True)

    # 2. Contiguous runs of non-filler words (keep hyphens joined inside words)
    # Split on clause punctuation first so "explain this verse: yada yada hi dharmasya" stays crisp
    for clause in re.split(r"[,:;?!.]+", query):
        words = re.findall(r"[^\W\d_]+(?:[-–’'][^\W\d_]+)*", clause, re.UNICODE)
        run: list[str] = []
        for w in words:
            base_low = unicodedata.normalize("NFKD", w)
            base_low = "".join(c for c in base_low if not unicodedata.combining(c)).lower()
            base_alpha = re.sub(r"[^a-z]", "", base_low)
            if base_alpha in _QUERY_FILLER_WORDS:
                if run:
                    _add(" ".join(run), require_multi_or_long=True)
                    run = []
            else:
                run.append(w)
        if run:
            _add(" ".join(run), require_multi_or_long=True)

    # 3. Also consider whole query if most tokens are non-filler (preserves Sanskrit words like "hi", "na", "sa", "as" inside a line)
    all_words = re.findall(r"[^\W\d_]+(?:[-–’'][^\W\d_]+)*", query, re.UNICODE)
    if len(all_words) >= 2:
        filler_count = sum(
            1
            for w in all_words
            if re.sub(r"[^a-z]", "", "".join(c for c in unicodedata.normalize("NFKD", w) if not unicodedata.combining(c)).lower())
            in _QUERY_FILLER_WORDS
        )
        if filler_count <= len(all_words) // 2:
            _add(" ".join(all_words), require_multi_or_long=True)

    return candidates


def _score_canon_against_target(q_canon: str, q_tris: set[str], target: str, target_tris: set[str]) -> float:
    """Fast space/hyphen-insensitive sliding-window fuzzy match score in [0, 1]."""
    if not q_canon or not target:
        return 0.0
    if q_canon in target:
        return 1.0
    q_len = len(q_canon)
    t_len = len(target)
    if t_len <= q_len + 4:
        return difflib.SequenceMatcher(None, q_canon, target).ratio()

    # Quick trigram overlap prefilter
    overlap = len(q_tris & target_tris)
    if overlap < max(2, len(q_tris) // 4):
        return 0.0

    # Anchor candidate start offsets using matching 3-grams
    anchor_starts: set[int] = set()
    for i in range(0, q_len - 2, max(1, (q_len - 2) // 6)):
        tri = q_canon[i : i + 3]
        pos = target.find(tri)
        while pos != -1:
            start = max(0, pos - i)
            if start + min(q_len, t_len) <= t_len + 2:
                anchor_starts.add(start)
            pos = target.find(tri, pos + 1)

    if not anchor_starts:
        return 0.0

    best = 0.0
    for start in sorted(anchor_starts)[:20]:
        end = min(t_len, start + q_len)
        window = target[start:end]
        if abs(len(window) - q_len) > max(4, int(q_len * 0.25)):
            continue
        score = difflib.SequenceMatcher(None, q_canon, window).ratio()
        if score > best:
            best = score
            if best >= 0.99:
                break
        # Also allow slightly shorter/longer window for 1-2 char insertions/deletions
        if start + q_len + 2 <= t_len:
            s2 = difflib.SequenceMatcher(None, q_canon, target[start : start + q_len + 2]).ratio()
            if s2 > best:
                best = s2
    return best


def match_sanskrit_line(query: str) -> tuple[dict | None, float]:
    """Fuzzy-match any part/line of a Romanized Sanskrit verse, ignoring spaces, hyphens, and extra words."""
    candidates = _extract_sanskrit_candidates(query)
    if not candidates:
        return None, 0.0

    aux = _load_aux_data()
    best_info = None
    best_score = 0.0

    for _, q_canon in candidates:
        q_tris = _trigrams(q_canon)
        for _, info, entries in aux["translit_index"]:
            for target, target_tris in entries:
                score = _score_canon_against_target(q_canon, q_tris, target, target_tris)
                if score > best_score:
                    best_score = score
                    best_info = info
                    if best_score == 1.0:
                        return best_info, 1.0

    if best_info is not None and best_score >= 0.82:
        return best_info, round(best_score, 4)
    return None, round(best_score, 4)


class _FatalClientError(RuntimeError):
    """Raised on bad API key / bad request so callers abort immediately without retrying."""


def _scrub_secret(text: str) -> str:
    secret = _CLIENT_CACHE.get("api_key", "") or os.getenv("GEMINI_API_KEY", "").strip()
    if secret and secret in text:
        return text.replace(secret, "[REDACTED]")
    return text


def _log_internal(context: str, detail: str) -> None:
    """Log real technical causes to terminal only, never printing API keys."""
    safe = _scrub_secret(str(detail))
    print(f"[Gita Sarathi] {context}: {safe}")


def _get_client_and_models() -> tuple[genai.Client, list[str]]:
    load_dotenv(BASE_DIR / ".env")
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    primary = os.getenv("GEMINI_MODEL", "").strip()
    fallback_raw = os.getenv("GEMINI_FALLBACK_MODELS", "")
    fallbacks = [m.strip() for m in fallback_raw.split(",") if m.strip()]

    models: list[str] = []
    for m in [primary, *fallbacks]:
        if m and m not in models:
            models.append(m)

    if not api_key:
        raise RuntimeError("Missing GEMINI_API_KEY in environment")
    if not models:
        raise RuntimeError("Missing GEMINI_MODEL in environment")

    if _CLIENT_CACHE.get("api_key") != api_key:
        _CLIENT_CACHE["client"] = genai.Client(
            api_key=api_key,
            http_options=types.HttpOptions(timeout=25000),
        )
        _CLIENT_CACHE["api_key"] = api_key
    return _CLIENT_CACHE["client"], models


def _is_fatal_client_error(exc: Exception) -> bool:
    """True for bad key / auth / bad request errors that must NOT retry or fall back."""
    msg = str(exc).upper()
    fatal_tokens = (
        "API_KEY_INVALID", "API KEY NOT VALID", "INVALID API KEY",
        "UNAUTHENTICATED", "PERMISSION_DENIED", "INVALID_ARGUMENT",
        "BAD_REQUEST", "401", "403", "400",
    )
    return any(tok in msg for tok in fatal_tokens)


def _is_rate_limit_error(exc: Exception) -> bool:
    msg = str(exc).upper()
    return any(tok in msg for tok in ("429", "RESOURCE_EXHAUSTED", "RATE_LIMIT", "RATE LIMIT", "QUOTA"))


def _is_fallback_error(exc: Exception) -> bool:
    """True for rate limits, busy/server errors, timeouts, or model-not-found."""
    msg = str(exc).upper()
    return any(
        tok in msg
        for tok in (
            "429", "RESOURCE_EXHAUSTED", "RATE_LIMIT", "RATE LIMIT", "QUOTA",
            "503", "500", "502", "504", "UNAVAILABLE", "HIGH DEMAND", "OVERLOADED",
            "DEADLINE_EXCEEDED", "TIMEOUT", "TIMED OUT",
            "404", "NOT_FOUND", "NOT FOUND", "IS NOT SUPPORTED", "UNKNOWN MODEL",
        )
    )


def _call_gemini(
    contents: str,
    system_instruction: str,
    temperature: float = TEMPERATURE,
) -> str:
    """Try GEMINI_MODEL, then each GEMINI_FALLBACK_MODELS entry, with cooldown on 429."""
    client, models = _get_client_and_models()
    now = time.monotonic()

    # Build ordered list skipping models currently on rate-limit cooldown
    active_models = [m for m in models if _MODEL_COOLDOWN_UNTIL.get(m, 0.0) <= now]
    if not active_models:
        # All models are in cooldown; log and fail immediately without hammering them
        remaining = min(_MODEL_COOLDOWN_UNTIL.get(m, now) - now for m in models)
        _log_internal("models", f"All models on rate-limit cooldown (~{max(0.0, remaining):.0f}s left)")
        raise RuntimeError("All configured models are temporarily rate-limited")

    last_err: Exception | None = None
    for idx, model in enumerate(active_models):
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
            safe_msg = _scrub_secret(str(exc))

            # Do NOT retry or move on for bad API key / bad request
            if _is_fatal_client_error(exc):
                _log_internal(f"fatal error on {model}", f"{type(exc).__name__}: {safe_msg}")
                raise _FatalClientError("Fatal API client error") from None

            if _is_rate_limit_error(exc):
                _MODEL_COOLDOWN_UNTIL[model] = time.monotonic() + RATE_LIMIT_COOLDOWN_S
                _log_internal(
                    f"rate-limited {model} (cooldown {RATE_LIMIT_COOLDOWN_S:.0f}s)",
                    f"{type(exc).__name__}: {safe_msg[:220]}",
                )
                continue

            if _is_fallback_error(exc):
                _log_internal(
                    f"fallback from {model} ({idx + 1}/{len(active_models)})",
                    f"{type(exc).__name__}: {safe_msg[:220]}",
                )
                continue

            # Unknown/network error (e.g. DNS, connection refused) — log and stop
            _log_internal(f"unexpected error on {model}", f"{type(exc).__name__}: {safe_msg[:220]}")
            raise RuntimeError("Model request failed") from None

    _log_internal("models", f"All candidate models failed. Last: {type(last_err).__name__}: {last_err}")
    raise RuntimeError("All configured models failed") from None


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


def _detect_requested_verse_parts(question: str) -> set[str]:
    low = question.lower()
    parts: set[str] = set()
    if any(k in low for k in ("devanagari", "sanskrit image", "sanskrit script", "in sanskrit", "sanskrit of", "sanskrit verse", "the sanskrit", "give sanskrit", "show sanskrit")):
        parts.add("sanskrit")
    if any(k in low for k in ("transliteration", "english letter", "english-letter", "roman", "pronounc", "in english letters", "sanskrit in english")):
        parts.add("transliteration")
    if any(k in low for k in ("word for word", "word-for-word", "word meaning", "word meanings", "synonyms", "meaning of each word", "meaning of every word", "individual word")):
        parts.add("word_for_word")
    if "translation" in low or "mean" in low:
        parts.add("translation")
    if "purport" in low or "explain" in low or "commentary" in low:
        parts.add("purport")
    # Plain "sanskrit" alone asks for Devanagari (+ translit if user just wants the verse in Sanskrit)
    if re.search(r"\bsanskrit\b", low) and "sanskrit" not in parts and "transliteration" not in parts:
        parts.add("sanskrit")
    return parts


def _detect_identity_question(question: str) -> bool:
    """Detect questions about what model/company powers or built the app, or whether it is human."""
    low = re.sub(r"\s+", " ", question.lower()).strip()
    patterns = (
        r"\b(what|which)\s+(ai\s+)?(model|llm|engine|company|tech|technology|service|api)\b",
        r"\b(powered|run|runs|running|built|backed|made)\s+by\s+(what|which|who|ai|google|openai|anthropic|meta|gemini|gpt|chatgpt|claude)\b",
        r"\bwhat\s+powers\s+(you|this|the\s+app|gita\s+sarathi)\b",
        r"\bwho\s+(powers|trained|created|built|made)\s+(you|this\s+app|this\s+bot|this\s+ai|gita\s+sarathi)\b",
        r"\bare\s+you\s+(a\s+|an\s+)?(human|person|real\s+person|bot|ai|gemini|chatgpt|gpt|claude|openai|google|llama)\b",
        r"\b(do\s+you\s+use|using|is\s+this)\s+(gemini|chatgpt|gpt|openai|claude|anthropic|google\s+ai|llama)\b",
        r"\bwhat\s+(are|is)\s+you\b",
        r"\bwho\s+are\s+you\b",
    )
    return any(re.search(p, low) for p in patterns)


def _detect_book_fact_intent(question: str) -> bool:
    low = question.lower()
    if any(k in low for k in (
        "how many chapters", "number of chapters", "total chapters",
        "how many verses", "number of verses", "total verses",
        "how many slokas", "how many shlokas", "total slokas", "total shlokas",
        "list of chapters", "list all chapters", "all chapters", "all 18 chapters",
        "tell me the chapters", "chapters of the gita", "chapters in the gita",
        "chapter names", "chapter titles", "titles of chapters", "names of the chapters",
        "name of all chapters", "name of chapter", "title of chapter", "what is chapter",
        "who speaks in", "speakers in", "who are the speakers", "main speakers",
    )):
        return True
    if re.search(r"\bchapter\s+\d{1,2}\s+(title|name|called|about|verses|verse count)\b", low):
        return True
    if re.search(r"\bhow many (verses|shlokas|slokas)\b.*\bchapter\s+\d{1,2}\b", low):
        return True
    return False


def _answer_book_facts(question: str) -> dict:
    """Answer book metadata questions directly from local metadata (no AI call)."""
    info = _load_aux_data()["book_info"]
    if not info:
        _log_internal("book_info", "data/book_info.json is missing or empty")
        return {
            "question": question,
            "rewritten_query": question,
            "route": "b",
            "answer": FRIENDLY_ERROR,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "book_info",
            "error": True,
            "is_busy": False,
        }

    low = question.lower()
    chapters = info.get("chapters", [])
    ch_match = re.search(r"\bchapter\s+(\d{1,2})\b", low)

    if ch_match and 1 <= int(ch_match.group(1)) <= 18:
        ch_num = int(ch_match.group(1))
        ch = next((c for c in chapters if c["chapter"] == ch_num), None)
        if ch:
            page_str = (
                f"Pages {ch['printed_page_start']}–{ch['printed_page_end']}"
                if ch.get("printed_page_start") and ch.get("printed_page_end")
                else ""
            )
            page_clause = f" ({page_str})" if page_str else ""
            ans = (
                f"**Chapter {ch['chapter']}: {ch['title']}**\n\n"
                f"* **Verses:** {ch['verse_count']}{page_clause}"
            )
            return {
                "question": question,
                "rewritten_query": question,
                "route": "b",
                "answer": ans,
                "retrieved_verses": [],
                "sources": [],
                "quoted_verses": [],
                "unverified_citations": [],
                "unverified_quotes": [],
                "retrieval_mode": "book_info",
                "error": None,
                "is_busy": False,
            }

    lines = []
    if any(k in low for k in ("speaker", "who speaks")):
        lines.append("**Speakers in Bhagavad-gita As It Is**")
        for sp in info.get("speakers", []):
            lines.append(f"* **{sp['name']}** — {sp['speeches']} speech introductions")
        if not any(k in low for k in ("chapter", "verse", "title", "name")):
            return {
                "question": question,
                "rewritten_query": question,
                "route": "b",
                "answer": "\n".join(lines),
                "retrieved_verses": [],
                "sources": [],
                "quoted_verses": [],
                "unverified_citations": [],
                "unverified_quotes": [],
                "retrieval_mode": "book_info",
                "error": None,
                "is_busy": False,
            }
        lines.append("")

    if any(k in low for k in ("how many chapters", "number of chapters", "total chapters", "how many verses", "number of verses", "total verses")):
        lines.append(
            f"**{info.get('title', 'Bhagavad-gita As It Is')}** ({info.get('edition', '')}) has "
            f"**{info.get('total_chapters', 18)} chapters** and **{info.get('total_verses', 700)} verses**."
        )
        lines.append("")

    if any(k in low for k in ("title", "name", "list", "all chapters", "all 18")) or not lines:
        lines.append("**Chapters and Verse Counts**")
        for c in chapters:
            p_str = (
                f" — pp. {c['printed_page_start']}–{c['printed_page_end']}"
                if c.get("printed_page_start") and c.get("printed_page_end")
                else ""
            )
            lines.append(f"{c['chapter']}. **{c['title']}** ({c['verse_count']} verses{p_str})")

    return {
        "question": question,
        "rewritten_query": question,
        "route": "b",
        "answer": "\n".join(lines),
        "retrieved_verses": [],
        "sources": [],
        "quoted_verses": [],
        "unverified_citations": [],
        "unverified_quotes": [],
        "retrieval_mode": "book_info",
        "error": None,
        "is_busy": False,
    }


def _extract_last_verse_from_history(history: list[dict] | None) -> tuple[int, int] | None:
    if not history:
        return None
    for msg in reversed(history):
        if msg.get("role") == "assistant":
            m = _CITE_RE.search(msg.get("content", ""))
            if m:
                return int(m.group(1)), int(m.group(2))
    return None


def _build_verse_detail_response(
    question: str,
    ch: int,
    v: int,
    requested_parts: set[str],
    match_note: str = "",
) -> dict:
    """Return exact Devanagari crop, transliteration, word-for-word, and translation from local files."""
    res = retriever._load_resources()
    aux = _load_aux_data()
    rec = None
    matched_key = None
    for key, r in sorted(res["verse_by_key"].items()):
        rc, vs, ve = key
        if rc == ch and vs <= v <= ve:
            rec = r
            matched_key = key
            break

    if rec is None or matched_key is None:
        return {
            "question": question,
            "rewritten_query": question,
            "route": "a",
            "answer": f"Could not find BG {ch}.{v} in the book.",
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "direct",
            "error": None,
            "is_busy": False,
        }

    _, vs, ve = matched_key
    label_num = f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"
    label = f"BG {label_num}"
    tl_info = aux["translit"].get(label_num, {})
    ps, pe = rec["pdf_page_start"], rec["pdf_page_end"]
    pr_s, pr_e = _printed_page(ps), _printed_page(pe)
    page_str = (
        f"Pages {pr_s}–{pr_e}" if pr_s and pr_e and pr_s != pr_e
        else (f"Page {pr_s or pr_e}" if (pr_s or pr_e) else "")
    )

    # Default when user just typed "BG 4.7" or a Sanskrit line: show translation + what exists cleanly
    if not requested_parts:
        requested_parts = {"sanskrit", "transliteration", "word_for_word", "translation"}
    elif requested_parts == {"translation"}:
        # e.g. "what does yada yada hi dharmasya mean"
        requested_parts = {"sanskrit", "transliteration", "word_for_word", "translation"}

    detail_payload = {
        "label": label,
        "chapter": ch,
        "verse_start": vs,
        "verse_end": ve,
        "pdf_page_start": ps,
        "pdf_page_end": pe,
        "printed_page_start": pr_s,
        "printed_page_end": pr_e,
        "requested_parts": sorted(requested_parts),
        "crop_file": tl_info.get("crop_file"),
        "crop_status": tl_info.get("crop_status", "missing"),
        "transliteration": tl_info.get("transliteration", ""),
        "transliteration_status": tl_info.get("transliteration_status", "missing"),
        "word_for_word": tl_info.get("word_for_word", ""),
        "word_for_word_status": tl_info.get("word_for_word_status", "missing"),
        "translation": rec.get("translation", ""),
        "purport": rec.get("purport", ""),
    }

    # Compose exact text reply ONLY from stored OCR files (never generated by Gemini!)
    heading = f"**{label}**" + (f" · {page_str}" if page_str else "")
    parts_md = [heading]

    if "sanskrit" in requested_parts:
        cs = detail_payload["crop_status"]
        if detail_payload["crop_file"] and cs == "ok":
            parts_md.append("**Sanskrit (Devanagari)**\nShown below from the scanned book page.")
        elif detail_payload["crop_file"] and cs == "doubtful":
            parts_md.append("**Sanskrit (Devanagari)**\nShown below from the scanned book page *(crop marked doubtful — please verify with View scanned page).*")
        else:
            parts_md.append("**Sanskrit (Devanagari)**\n*Crop not available for this verse — please use View scanned page.*")

    if "transliteration" in requested_parts:
        ts = detail_payload["transliteration_status"]
        tl_txt = detail_payload["transliteration"]
        if tl_txt:
            warn = " *(OCR reading marked doubtful — please verify with View scanned page.)*" if ts == "doubtful" else ""
            parts_md.append(f"**English-letter Sanskrit (Transliteration)**{warn}\n{tl_txt}")
        else:
            parts_md.append("**English-letter Sanskrit (Transliteration)**\n*Not extracted reliably for this verse — please use View scanned page.*")

    if "word_for_word" in requested_parts:
        ws = detail_payload["word_for_word_status"]
        w_txt = detail_payload["word_for_word"]
        if w_txt:
            warn = " *(OCR reading marked doubtful — please verify with View scanned page.)*" if ws == "doubtful" else ""
            parts_md.append(f"**Word-for-Word Meanings**{warn}\n{w_txt}")
        else:
            parts_md.append("**Word-for-Word Meanings**\n*Not extracted reliably for this verse — please use View scanned page.*")

    if "translation" in requested_parts:
        parts_md.append(f"**Verse Translation**\n\"{rec['translation']}\" ({label})")

    excerpt = ""
    if rec.get("purport"):
        p_txt = rec["purport"].strip()
        excerpt = p_txt if len(p_txt) <= 450 else p_txt[:450].rsplit(" ", 1)[0] + "..."

    source = {
        "label": label,
        "chapter": ch,
        "verse_start": vs,
        "verse_end": ve,
        "pdf_page_start": ps,
        "pdf_page_end": pe,
        "printed_page_start": pr_s,
        "printed_page_end": pr_e,
        "translation": rec["translation"],
        "purport_excerpt": excerpt,
        "signals": ["direct"],
        "rerank_score": None,
    }

    return {
        "question": question,
        "rewritten_query": label,
        "route": "a",
        "answer": "\n\n".join(parts_md),
        "retrieved_verses": [label_num],
        "sources": [source],
        "verse_detail": detail_payload,
        "quoted_verses": [{
            "label": label,
            "pdf_page_start": ps,
            "pdf_page_end": pe,
            "translation": rec["translation"],
        }],
        "unverified_citations": [],
        "unverified_quotes": [],
        "retrieval_mode": "direct",
        "error": None,
        "is_busy": False,
    }


def route_question(question: str, history: list[dict] | None = None) -> tuple[str, dict]:
    """Classify question BEFORE any search into a / b / c / d."""
    # 1. Explicit verse reference
    ref = retriever.parse_verse_ref(question)
    if ref is not None:
        return "a", {"kind": "ref", "chapter": ref[0], "verse": ref[1]}

    # 2. Fuzzy match Sanskrit transliteration line
    matched_tl, score = match_sanskrit_line(question)
    if matched_tl is not None:
        return "a", {
            "kind": "sanskrit",
            "chapter": matched_tl["chapter"],
            "verse": matched_tl["verse_start"],
            "score": score,
            "label": matched_tl["label"],
        }

    # 3. Book facts deterministic check
    if _detect_book_fact_intent(question):
        return "b", {}

    # 4. Follow-up asking specifically for Sanskrit / translit / word meanings of previous verse
    req_parts = _detect_requested_verse_parts(question)
    if req_parts & {"sanskrit", "transliteration", "word_for_word"}:
        prev_ref = _extract_last_verse_from_history(history)
        if prev_ref and len(question.split()) <= 12:
            return "a", {"kind": "followup_detail", "chapter": prev_ref[0], "verse": prev_ref[1]}

    # 5. Semantic router via Gemini (using chat history)
    hist_text = _format_history(history, max_turns=3)
    if hist_text:
        prompt = f"Conversation history:\n{hist_text}\n\nLatest question: {question}\n\nCategory (a, b, c, or d):"
    else:
        prompt = f"Question: {question}\n\nCategory (a, b, c, or d):"
    try:
        raw = _call_gemini(prompt, system_instruction=_ROUTER_SYSTEM, temperature=0.0).lower().strip()
        letter = raw[:1] if raw and raw[:1] in ("a", "b", "c", "d") else "c"
        return letter, {}
    except _FatalClientError:
        raise
    except RuntimeError:
        return "c", {}


def _looks_like_refusal_or_answer(text: str) -> bool:
    low = text.lower().strip()
    if not low or len(low) > 260 or "\n" in text.strip():
        return True
    bad_phrases = (
        "provided context", "context is limited", "please ask a question",
        "i cannot", "i can't", "sorry", "as an ai", "do not answer",
        "does not answer", "outside the scope", "only answer questions",
    )
    return any(p in low for p in bad_phrases)


def rewrite_query(question: str, history: list[dict] | None = None) -> str:
    hist_text = _format_history(history)
    if hist_text:
        prompt = f"Conversation history:\n{hist_text}\n\nLatest question: {question}\n\nRewritten search question:"
    else:
        prompt = f"Question: {question}\n\nRewritten search question:"
    try:
        rewritten = _call_gemini(prompt, system_instruction=_REWRITE_SYSTEM, temperature=0.0)
    except _FatalClientError:
        raise
    except RuntimeError:
        return question
    cleaned = rewritten.strip().strip('"').strip("'")
    return question if _looks_like_refusal_or_answer(cleaned) else cleaned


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
    t = _HYPHEN_BREAK_RE.sub(r"\1\2", text)
    t = t.replace("’", "'").replace("‘", "'").replace("“", '"').replace("”", '"')
    t = t.replace("—", "-").replace("–", "-")
    t = re.sub(r"\s+", " ", t).strip().lower()
    t = re.sub(r"[^a-z0-9\s]", "", t)
    return re.sub(r"\s+", " ", t).strip()


def verify_citations(answer_text: str, retrieved_verses: list[dict]) -> tuple[list[dict], list[str]]:
    res = retriever._load_resources()
    verse_by_key = res["verse_by_key"]
    allowed_ranges = [(v["chapter"], v["verse_start"], v["verse_end"]) for v in retrieved_verses]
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
    phrases: list[str] = []
    for line in text.splitlines():
        for m in _CURLY_QUOTE_RE.finditer(line):
            phrases.append(m.group(1).strip())
        positions = [i for i, ch in enumerate(line) if ch == '"']
        for i in range(0, len(positions) - 1, 2):
            span = line[positions[i] + 1 : positions[i + 1]].strip()
            if span:
                phrases.append(span)
    return phrases


def verify_quotes(answer_text: str, retrieved_verses: list[dict]) -> list[str]:
    corpus_parts = []
    for v in retrieved_verses:
        corpus_parts.append(v.get("translation", ""))
        corpus_parts.extend(v.get("purport_chunks", []))
    norm_corpus = _norm_for_quote_check(" \n ".join(corpus_parts))
    ignore_norm = _norm_for_quote_check(
        "The retrieved passages from Bhagavad-gita As It Is do not directly answer this question."
    )
    unmatched: list[str] = []
    for raw_quote in _extract_quoted_phrases(answer_text):
        if len(raw_quote) < 12 or _norm_for_quote_check(raw_quote) == ignore_norm:
            continue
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
        ps, pe = v["pdf_page_start"], v["pdf_page_end"]
        sources.append({
            "label": f"BG {v['label']}",
            "chapter": v["chapter"],
            "verse_start": v["verse_start"],
            "verse_end": v["verse_end"],
            "pdf_page_start": ps,
            "pdf_page_end": pe,
            "printed_page_start": _printed_page(ps),
            "printed_page_end": _printed_page(pe),
            "translation": v["translation"],
            "purport_excerpt": excerpt,
            "signals": v.get("signals", []),
            "rerank_score": v.get("rerank_score"),
        })
    return sources


def _explain_direct_verse(
    question: str,
    ch: int,
    v: int,
    requested_parts: set[str],
    match_note: str = "",
    history: list[dict] | None = None,
) -> dict:
    """Fetch an exact matched verse directly from data/verses.jsonl and explain it with Gemini."""
    res = retriever._load_resources()
    aux = _load_aux_data()
    rec = None
    matched_key = None
    for key, r in sorted(res["verse_by_key"].items()):
        rc, vs, ve = key
        if rc == ch and vs <= v <= ve:
            rec = r
            matched_key = key
            break

    if rec is None or matched_key is None:
        return {
            "question": question,
            "rewritten_query": question,
            "route": "a",
            "answer": f"Could not find BG {ch}.{v} in the book.",
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "direct",
            "error": None,
            "is_busy": False,
        }

    _, vs, ve = matched_key
    label_num = f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"
    label = f"BG {label_num}"
    tl_info = aux["translit"].get(label_num, {})
    ps, pe = rec["pdf_page_start"], rec["pdf_page_end"]
    pr_s, pr_e = _printed_page(ps), _printed_page(pe)

    purport_text = (rec.get("purport") or "").strip()
    retrieved_verse = {
        "label": label_num,
        "chapter": ch,
        "verse_start": vs,
        "verse_end": ve,
        "pdf_page_start": ps,
        "pdf_page_end": pe,
        "translation": rec.get("translation", ""),
        "purport_chunks": [purport_text] if purport_text else [],
        "signals": ["direct"],
        "rerank_score": None,
    }
    retrieved = {"mode": "direct_explain", "verses": [retrieved_verse]}
    context = _build_context(retrieved)

    hist_text = _format_history(history)
    prompt_parts = []
    if hist_text:
        prompt_parts.append(f"Conversation history:\n{hist_text}")
    prompt_parts.append(f"Retrieved passages:\n{context}")
    prompt_parts.append(
        f"User question: {question}\n"
        f"(This question matched {label} directly. Explain {label} clearly using ONLY the passage above.)"
    )
    prompt = "\n\n".join(prompt_parts)

    try:
        answer_text = _call_gemini(prompt, system_instruction=_ANSWER_SYSTEM, temperature=TEMPERATURE)
        api_error = None
    except Exception as exc:
        _log_internal("direct_explain", f"{type(exc).__name__}: {exc}")
        api_error = True
        answer_text = FRIENDLY_ERROR

    if api_error or not answer_text:
        return {
            "question": question,
            "rewritten_query": label,
            "route": "a",
            "answer": FRIENDLY_ERROR,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "error",
            "error": True,
            "is_busy": False,
        }

    quoted_verses, unverified = verify_citations(answer_text, [retrieved_verse])
    unverified_quotes = verify_quotes(answer_text, [retrieved_verse])

    warnings = []
    if unverified:
        warnings.append("Unverified citations (not in retrieved passages): " + ", ".join(unverified))
    if unverified_quotes:
        short_list = "; ".join(f'"{q[:80]}..."' if len(q) > 80 else f'"{q}"' for q in unverified_quotes)
        warnings.append("Quote check warning (not found verbatim in retrieved passages): " + short_list)
    if warnings:
        answer_text += "\n\n[" + " | ".join(warnings) + "]"

    # Attach verse_detail so the UI still displays the View scanned page button (and crop if requested)
    detail_payload = {
        "label": label,
        "chapter": ch,
        "verse_start": vs,
        "verse_end": ve,
        "pdf_page_start": ps,
        "pdf_page_end": pe,
        "printed_page_start": pr_s,
        "printed_page_end": pr_e,
        "requested_parts": sorted(requested_parts),
        "crop_file": tl_info.get("crop_file"),
        "crop_status": tl_info.get("crop_status", "missing"),
        "transliteration": tl_info.get("transliteration", ""),
        "transliteration_status": tl_info.get("transliteration_status", "missing"),
        "word_for_word": tl_info.get("word_for_word", ""),
        "word_for_word_status": tl_info.get("word_for_word_status", "missing"),
        "translation": rec.get("translation", ""),
        "purport": purport_text,
    }

    return {
        "question": question,
        "rewritten_query": label,
        "route": "a",
        "answer": answer_text,
        "retrieved_verses": [label_num],
        "sources": _build_sources(retrieved),
        "verse_detail": detail_payload,
        "quoted_verses": quoted_verses or [{
            "label": label,
            "pdf_page_start": ps,
            "pdf_page_end": pe,
            "translation": rec["translation"],
        }],
        "unverified_citations": unverified,
        "unverified_quotes": unverified_quotes,
        "retrieval_mode": "direct_explain",
        "error": None,
        "is_busy": False,
    }


def answer_question(question: str, history: list[dict] | None = None) -> dict:
    """Route FIRST -> handle identity/direct/facts/unrelated -> otherwise hybrid RAG + verification."""
    try:
        return _answer_question_impl(question, history=history)
    except Exception as exc:
        _log_internal("answer_question", f"{type(exc).__name__}: {exc}")
        return {
            "question": question,
            "rewritten_query": "",
            "route": "error",
            "answer": FRIENDLY_ERROR,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "error",
            "error": True,
            "is_busy": False,
        }


def _answer_question_impl(question: str, history: list[dict] | None = None) -> dict:
    # 0. Identity questions (answered deterministically even when AI service is offline)
    if _detect_identity_question(question):
        return {
            "question": question,
            "rewritten_query": "",
            "route": "identity",
            "answer": IDENTITY_REPLY,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "identity",
            "error": None,
            "is_busy": False,
        }

    route, meta = route_question(question, history=history)

    # Route (d): unrelated -> NO search, NO sources, exact reply
    if route == "d":
        return {
            "question": question,
            "rewritten_query": "",
            "route": "d",
            "answer": UNRELATED_REPLY,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "refused_unrelated",
            "error": None,
            "is_busy": False,
        }

    # Route (b): book facts -> answer directly from data/book_info.json
    if route == "b":
        return _answer_book_facts(question)

    # Route (a): verse lookup by number or Sanskrit line, or follow-up asking for Sanskrit/translit/word meanings
    if route == "a" and "chapter" in meta and "verse" in meta:
        req_parts = _detect_requested_verse_parts(question)
        # When user asks to explain a matched verse, fetch that EXACT verse directly and explain it
        if "purport" in req_parts and not (req_parts & {"sanskrit", "transliteration", "word_for_word"}):
            return _explain_direct_verse(
                question, meta["chapter"], meta["verse"], req_parts, history=history
            )
        return _build_verse_detail_response(
            question, meta["chapter"], meta["verse"], req_parts
        )

    # Route (c): Gita teachings / story / life problems / follow-ups -> hybrid RAG
    rewritten = rewrite_query(question, history=history)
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

    try:
        answer_text = _call_gemini(prompt, system_instruction=_ANSWER_SYSTEM, temperature=TEMPERATURE)
        api_error = None
    except Exception as exc:
        _log_internal("rag_answer", f"{type(exc).__name__}: {exc}")
        api_error = True
        answer_text = FRIENDLY_ERROR

    if api_error or not answer_text:
        return {
            "question": question,
            "rewritten_query": rewritten,
            "route": "c",
            "answer": FRIENDLY_ERROR,
            "retrieved_verses": [],
            "sources": [],
            "quoted_verses": [],
            "unverified_citations": [],
            "unverified_quotes": [],
            "retrieval_mode": "error",
            "error": True,
            "is_busy": False,
        }

    quoted_verses, unverified = verify_citations(answer_text, retrieved_verses)
    unverified_quotes = verify_quotes(answer_text, retrieved_verses)

    warnings = []
    if unverified:
        warnings.append("Unverified citations (not in retrieved passages): " + ", ".join(unverified))
    if unverified_quotes:
        short_list = "; ".join(f'"{q[:80]}..."' if len(q) > 80 else f'"{q}"' for q in unverified_quotes)
        warnings.append("Quote check warning (not found verbatim in retrieved passages): " + short_list)
    if warnings:
        answer_text += "\n\n[" + " | ".join(warnings) + "]"

    return {
        "question": question,
        "rewritten_query": rewritten,
        "route": "c",
        "answer": answer_text,
        "retrieved_verses": [v["label"] for v in retrieved_verses],
        "sources": _build_sources(retrieved),
        "quoted_verses": quoted_verses,
        "unverified_citations": unverified,
        "unverified_quotes": unverified_quotes,
        "retrieval_mode": retrieved.get("mode"),
        "error": None,
        "is_busy": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Ask a grounded question over Bhagavad-gita As It Is")
    parser.add_argument("question", type=str, help="Question to ask")
    args = parser.parse_args()
    out = answer_question(args.question)
    print(f"Route  : {out.get('route')} | Mode: {out.get('retrieval_mode')}")
    print(f"Sources: {out.get('retrieved_verses')}")
    print(f"\n{out['answer']}")
    return 1 if out["error"] else 0


if __name__ == "__main__":
    raise SystemExit(main())
