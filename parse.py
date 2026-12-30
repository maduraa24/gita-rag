"""Parse data/ocr/page_XXXX.txt into data/verses.jsonl without rewriting book text."""

import json
import os
from pathlib import Path
import re

OCR_DIR = Path("data/ocr")
OUT_PATH = Path("data/verses.jsonl")
FIXES_PATH = Path("data/fixes.json")

CHAPTER_WORDS = {
    "ONE": 1, "TWO": 2, "THREE": 3, "FOUR": 4, "FIVE": 5, "SIX": 6,
    "SEVEN": 7, "EIGHT": 8, "NINE": 9, "TEN": 10, "ELEVEN": 11, "TWELVE": 12,
    "THIRTEEN": 13, "FOURTEEN": 14, "FIFTEEN": 15, "SIXTEEN": 16,
    "SEVENTEEN": 17, "EIGHTEEN": 18,
}

# Patterns for structural markers (tolerant of minor OCR noise)
CHAPTER_RE = re.compile(
    r"^\s*C\s*H\s*[A4]\s*P\s*T\s*[E3]\s*R\s+([A-Z]+)\s*$", re.IGNORECASE
)
TEXT_RE = re.compile(
    r"^[^\w\n]{0,4}\s*TE[XY]?TS?\s+(\d+)(?:\s*[-–—]\s*(\d+))?\s*[-–—.:]*$"
)
TRANS_RE = re.compile(
    r"^[^\w\n]{0,3}\s*T\s*R\s*A\s*N\s*S\s*[LJ1]\s*\.?\s*A\s*T\s*I\s*O\s*N(?:\s+\d+)?\W*$",
    re.IGNORECASE,
)
PURPORT_RE = re.compile(
    r"^[^\w\n]{0,3}\s*P\s*U\s*R\s*P\s*O\s*R\s*T\W*$", re.IGNORECASE
)
COLOPHON_RE = re.compile(
    r"(?i)^\s*Thus\s+end\s+the\s+Bhaktivedanta\s+Purports"
)
BACK_MATTER_RE = re.compile(r"(?i)^\s*Appendixes\s*$")
PLATE_RE = re.compile(r"(?i)\bplate\s*\d+\b")

# Running header patterns (even and odd pages, including noisy variants)
EVEN_HEADER_RE = re.compile(
    r"^\s*[\dA-Za-z.,|°'\"_]{0,8}\s*Bhagavad[-\s.]*[gp][iīr]t[aā][-.‘’'\"\s]*As\s*It\s*[I1l3]s\b.*$"
    r"|^\s*\d{1,3}\b.*\[\s*Ch\.?\s*\d+\W*$",
    re.IGNORECASE,
)
ODD_HEADER_RE = re.compile(
    r"^\s*[,.'`\"•°|_]?\s*Texts?\s+\d+(?:\s*[-–—]\s*\d+)?\s*[\]|]?\s+.+[\d\]][\W_]{0,4}$",
    re.IGNORECASE,
)
FRONT_HEADER_RE = re.compile(
    r"^\s*(?:Preface|Introduction)\s+[A-Za-z0-9]+\.?\s*$", re.IGNORECASE
)
STANDALONE_NUM_RE = re.compile(r"^\s*(?:\d{1,3}\.?|xl|xi|xii|xiii)\s*$", re.IGNORECASE)
EM_GLOSS_RE = re.compile(r"\w\s*[—–]\s*[A-Za-z]")


def load_fixes() -> dict:
    if not FIXES_PATH.is_file():
        return {"skip_pages": [], "replace_lines": {}, "overrides": []}
    data = json.loads(FIXES_PATH.read_text(encoding="utf-8"))
    print(f"Loaded fixes from {FIXES_PATH}")
    return data


def list_ocr_pages() -> list[tuple[int, Path]]:
    pages = []
    for path in sorted(OCR_DIR.glob("page_*.txt")):
        m = re.fullmatch(r"page_(\d+)\.txt", path.name)
        if m:
            pages.append((int(m.group(1)), path))
    return pages


def find_back_matter_start(page_texts: dict[int, str]) -> int:
    for pnum in sorted(page_texts):
        if pnum < 850:
            continue
        lines = [l.strip() for l in page_texts[pnum].splitlines() if l.strip()]
        if lines and len(page_texts[pnum].strip()) < 80 and BACK_MATTER_RE.match(lines[0]):
            return pnum
    return max(page_texts) + 1


def detect_plate_pages(page_texts: dict[int, str], back_start: int) -> set[int]:
    """Detect full-page color plates and sandwiched artwork-noise pages."""
    anchors = set()
    for pnum, text in page_texts.items():
        if pnum >= back_start:
            continue
        if len(text.strip()) < 450 and PLATE_RE.search(text):
            anchors.add(pnum)
    # Include short (< 350 chars) noise pages directly inside plate blocks
    plates = set(anchors)
    changed = True
    while changed:
        changed = False
        for pnum, text in page_texts.items():
            if pnum in plates or pnum >= back_start or pnum < 25:
                continue
            if len(text.strip()) < 350 and (
                (pnum - 1 in plates and pnum + 1 in plates)
                or (pnum - 1 in plates and pnum + 2 in plates)
                or (pnum - 2 in plates and pnum + 1 in plates)
            ):
                # Avoid accidentally swallowing real prose opener/footer pages
                if not re.search(r"(?i)\b(CHAPTER|TEXT|TRANSLATION|PURPORT|INTRODUCTION)\b", text):
                    plates.add(pnum)
                    changed = True
    return plates


def is_running_header(line: str, is_front_matter: bool = False) -> bool:
    s = line.strip()
    if not s:
        return False
    if EVEN_HEADER_RE.match(s) or ODD_HEADER_RE.match(s):
        return True
    if is_front_matter and (FRONT_HEADER_RE.match(s) or STANDALONE_NUM_RE.match(s)):
        return True
    return False


def strip_page_chrome(
    lines: list[str], is_front_matter: bool = False, is_opener: bool = False
) -> list[str]:
    """Remove top running header (plus stray OCR noise above it) and opener page number."""
    out = list(lines)
    # Find running header within first 4 non-empty lines
    non_empty_idxs = [i for i, l in enumerate(out) if l.strip()]
    for pos, idx in enumerate(non_empty_idxs[:3]):
        if is_running_header(out[idx], is_front_matter=is_front_matter):
            # Drop header and any short OCR-noise lines above it (e.g. "a ed", "|")
            if all(len(out[k].strip()) <= 16 for k in non_empty_idxs[:pos]):
                out = out[idx + 1 :]
            else:
                out.pop(idx)
            break
    # Drop isolated leading noise line on opener pages (e.g. p0101 "ieee ne iT")
    if is_opener:
        while out and not out[0].strip():
            out.pop(0)
        if out and len(out[0].strip()) <= 15 and not CHAPTER_RE.match(out[0].strip()):
            out.pop(0)
    # Drop trailing standalone page number on section/chapter openers
    if is_opener or is_front_matter:
        while out and not out[-1].strip():
            out.pop()
        if out and STANDALONE_NUM_RE.match(out[-1].strip()):
            out.pop()
    return out


def join_paragraphs(paragraphs: list[str]) -> str:
    """Join wrapped lines inside each paragraph with single spaces; keep blank-line breaks."""
    cleaned = []
    for para in paragraphs:
        lines = [l.strip() for l in para.splitlines() if l.strip()]
        if lines:
            cleaned.append(" ".join(lines))
    return "\n\n".join(cleaned)


def split_into_paragraphs(lines: list[str]) -> list[str]:
    paras: list[str] = []
    buf: list[str] = []
    for line in lines:
        if not line.strip():
            if buf:
                paras.append("\n".join(buf))
                buf = []
        else:
            buf.append(line.strip())
    if buf:
        paras.append("\n".join(buf))
    return paras


def is_synonym_or_sanskrit_para(para: str) -> bool:
    """True if paragraph is garbled Devanagari, Romanized Sanskrit, or word-for-word gloss."""
    text = " ".join(l.strip() for l in para.splitlines() if l.strip())
    if not text:
        return True
    # Word-for-word synonym glosses have em-dashes and semicolons
    em_hits = len(EM_GLOSS_RE.findall(text))
    if ";" in text and em_hits >= 2:
        return True
    if text.count(";") >= 3 and ("—" in text or "–" in text or "-" in text):
        return True
    if em_hits >= 3:
        return True
    # Single-line orphan synonym ending (e.g. "produced of." or "ca—and; eva—certainly.")
    if re.search(r"[—–]", text) and ";" in text and len(text) < 200:
        return True
    # Garbled Devanagari lines typically have high uppercase/symbol ratio or danda '|'
    letters = [c for c in text if c.isalpha()]
    if letters:
        upper_ratio = sum(1 for c in letters if c.isupper()) / len(letters)
        if upper_ratio > 0.55 and len(text) > 10:
            return True
    if text.count("|") >= 2 or re.search(r"\bII\s*$", text):
        return True
    # Romanized Sanskrit verse lines: short lines, no sentence-ending period, no common English prose
    lines = [l.strip() for l in para.splitlines() if l.strip()]
    if len(lines) <= 4 and all(len(l) <= 48 for l in lines) and not re.search(r"[.!?][\"'”’)]?\s*$", text):
        common_eng = len(re.findall(r"\b(the|is|are|was|were|and|of|to|in|that|who|which|he|his|they|their|my|me|you|not|for|with|as|by|from|one|all|this|be)\b", text, re.I))
        if common_eng <= 1:
            return True
    return False


def extract_fallback_translation(sanskrit_lines: list[str]) -> list[str]:
    """When TRANSLATION heading is missing, pull trailing English prose after synonyms."""
    paras = split_into_paragraphs(sanskrit_lines)
    if not paras:
        return []
    # Walk backwards until hitting a Sanskrit/synonym paragraph
    keep: list[str] = []
    for para in reversed(paras):
        if is_synonym_or_sanskrit_para(para):
            break
        keep.append(para)
    keep.reverse()
    return keep


def apply_line_replacements(page_num: int, lines: list[str], fixes: dict) -> list[str]:
    repl = fixes.get("replace_lines", {}).get(str(page_num))
    if not repl:
        return lines
    return [repl.get(l, l) for l in lines]


def atomic_write_jsonl(target: Path, records: list[dict]) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    try:
        with tmp.open("w", encoding="utf-8", newline="\n") as f:
            for rec in records:
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, target)
    except Exception:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise


def parse_book() -> tuple[list[dict], list[tuple[int, int, int, int, int]]]:
    fixes = load_fixes()
    skip_pages = {int(p) for p in fixes.get("skip_pages", [])}

    ocr_files = list_ocr_pages()
    page_texts = {pnum: path.read_text(encoding="utf-8") for pnum, path in ocr_files}

    back_start = find_back_matter_start(page_texts)
    plate_pages = detect_plate_pages(page_texts, back_start)
    print(
        f"Pages loaded: {len(page_texts)} | Back matter starts: p{back_start} | "
        f"Plate pages excluded ({len(plate_pages)}): {sorted(plate_pages)}"
    )
    if skip_pages:
        print(f"Skipping pages from fixes.json: {sorted(skip_pages)}")

    # 1. Locate Preface, Introduction, and Chapter 1..18 start pages
    preface_start = intro_start = None
    chapter_starts: dict[int, int] = {}
    for pnum in sorted(page_texts):
        if pnum >= back_start or pnum in plate_pages or pnum in skip_pages:
            continue
        lines = [l.strip() for l in page_texts[pnum].splitlines() if l.strip()]
        if not lines:
            continue
        if preface_start is None and lines[0] == "Preface":
            preface_start = pnum
        if intro_start is None and lines[0] == "INTRODUCTION":
            intro_start = pnum
        if pnum > 40:
            for l in lines[:3]:
                m = CHAPTER_RE.match(l)
                if m:
                    ch_num = CHAPTER_WORDS.get(m.group(1).upper())
                    if ch_num and ch_num not in chapter_starts:
                        chapter_starts[ch_num] = pnum
                        break

    records: list[dict] = []

    # 2. Front matter: Preface & Introduction
    def build_front_matter(title: str, start_p: int, end_p: int) -> dict:
        paras: list[str] = []
        used_pages: list[int] = []
        for pnum in range(start_p, end_p + 1):
            if pnum in plate_pages or pnum in skip_pages or pnum not in page_texts:
                continue
            raw_lines = apply_line_replacements(
                pnum, page_texts[pnum].splitlines(), fixes
            )
            # Skip standalone half-title page between Preface and Introduction
            joined_raw = " ".join(l.strip() for l in raw_lines if l.strip())
            if len(joined_raw) < 40 and "Bhagavad" in joined_raw:
                continue
            lines = strip_page_chrome(raw_lines, is_front_matter=True)
            # Drop the section title heading itself on the very first line of the opener
            if pnum == start_p:
                while lines and not lines[0].strip():
                    lines.pop(0)
                if lines and lines[0].strip().lower() == title.lower():
                    lines.pop(0)
            p_paras = split_into_paragraphs(lines)
            if p_paras:
                paras.extend(p_paras)
                used_pages.append(pnum)
        return {
            "type": "front_matter",
            "title": title,
            "text": join_paragraphs(paras),
            "pdf_page_start": used_pages[0],
            "pdf_page_end": used_pages[-1],
        }

    ch1_start = chapter_starts[1]
    if preface_start and intro_start:
        records.append(build_front_matter("Preface", preface_start, intro_start - 1))
    if intro_start:
        records.append(build_front_matter("Introduction", intro_start, ch1_start - 1))

    # 3. Parse Chapters 1..18
    chapter_opener_pages = set(chapter_starts.values())
    fallback_verses: list[tuple[int, int, int, int, int]] = []
    current_chapter = 0
    current: dict | None = None
    state = "idle"  # idle | sanskrit | translation | purport
    in_colophon = False

    def finalize_current() -> None:
        nonlocal current, state
        if current is None:
            return
        trans_paras = split_into_paragraphs(current["translation_lines"])
        purp_paras = split_into_paragraphs(current["purport_lines"])
        if not current["saw_trans_heading"] and current["sanskrit_lines"]:
            fb = extract_fallback_translation(current["sanskrit_lines"])
            if fb:
                trans_paras = fb
                fallback_verses.append((
                    current["chapter"],
                    current["verse_start"],
                    current["verse_end"],
                    current["pdf_page_start"],
                    current["pdf_page_end"],
                ))
        records.append({
            "type": "verse",
            "chapter": current["chapter"],
            "verse_start": current["verse_start"],
            "verse_end": current["verse_end"],
            "translation": join_paragraphs(trans_paras),
            "purport": join_paragraphs(purp_paras),
            "pdf_page_start": current["pdf_page_start"],
            "pdf_page_end": current["pdf_page_end"],
        })
        current = None
        state = "idle"

    def touch_page(pnum: int) -> None:
        if current is not None and pnum > current["pdf_page_end"]:
            current["pdf_page_end"] = pnum

    for pnum in sorted(page_texts):
        if pnum < ch1_start or pnum >= back_start:
            continue
        if pnum in plate_pages or pnum in skip_pages:
            continue

        raw_lines = apply_line_replacements(
            pnum, page_texts[pnum].splitlines(), fixes
        )
        is_opener = pnum in chapter_opener_pages
        lines = strip_page_chrome(raw_lines, is_opener=is_opener)

        # Update chapter when entering a chapter opener page
        if is_opener:
            for ch_num, sp in chapter_starts.items():
                if sp == pnum:
                    finalize_current()
                    current_chapter = ch_num
                    in_colophon = False
                    break

        for line in lines:
            s = line.strip()

            if COLOPHON_RE.match(s):
                in_colophon = True
                continue
            if in_colophon:
                continue

            if current_chapter and is_opener and state == "idle":
                # Skip chapter title / subtitle lines before first TEXT heading
                m_text = TEXT_RE.match(s)
                if not m_text:
                    continue

            m_text = TEXT_RE.match(s)
            if m_text:
                finalize_current()
                v_start = int(m_text.group(1))
                v_end = int(m_text.group(2)) if m_text.group(2) else v_start
                current = {
                    "chapter": current_chapter,
                    "verse_start": v_start,
                    "verse_end": v_end,
                    "sanskrit_lines": [],
                    "translation_lines": [],
                    "purport_lines": [],
                    "saw_trans_heading": False,
                    "pdf_page_start": pnum,
                    "pdf_page_end": pnum,
                }
                state = "sanskrit"
                continue

            if current is None:
                continue

            if TRANS_RE.match(s):
                current["saw_trans_heading"] = True
                state = "translation"
                touch_page(pnum)
                continue

            if PURPORT_RE.match(s):
                state = "purport"
                touch_page(pnum)
                continue

            if s:
                touch_page(pnum)
            if state == "sanskrit":
                current["sanskrit_lines"].append(line)
            elif state == "translation":
                current["translation_lines"].append(line)
            elif state == "purport":
                current["purport_lines"].append(line)

    finalize_current()

    # 4. Apply targeted field overrides from data/fixes.json if present
    for ov in fixes.get("overrides", []):
        for rec in records:
            if (
                rec.get("type") == "verse"
                and rec["chapter"] == ov.get("chapter")
                and rec["verse_start"] == ov.get("verse_start")
            ):
                rec[ov["field"]] = ov["value"]
                print(
                    f"Applied override: {ov['chapter']}.{ov['verse_start']} "
                    f"field={ov['field']!r}"
                )

    return records, fallback_verses


def main() -> int:
    records, fallback_verses = parse_book()
    atomic_write_jsonl(OUT_PATH, records)
    front_count = sum(1 for r in records if r["type"] == "front_matter")
    verse_count = sum(1 for r in records if r["type"] == "verse")
    print(f"Wrote {len(records)} records to {OUT_PATH} (front_matter={front_count}, verses={verse_count})")
    print(f"Fallback translations (no TRANSLATION heading): {len(fallback_verses)}")
    for ch, vs, ve, ps, pe in fallback_verses:
        label = f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"
        print(f"  {label} (p{ps}-p{pe})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
