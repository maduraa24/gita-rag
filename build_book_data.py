"""Build data/book_info.json and data/translit.json verbatim from data/ocr and data/verses.jsonl."""

import json
import os
from pathlib import Path
import re

import parse as book_parser

OCR_DIR = Path("data/ocr")
VERSES_PATH = Path("data/verses.jsonl")
PRINTED_PAGES_PATH = Path("data/printed_pages.json")
BOOK_INFO_PATH = Path("data/book_info.json")
TRANSLIT_PATH = Path("data/translit.json")
CROPS_DIR = Path("data/shloka_crops")

EM_PAIR_RE = re.compile(r"[A-Za-z][A-Za-z'’\-]*\s*(?:[—–]|--)\s*[A-Za-z]")


def atomic_write_json(target: Path, payload) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, target)


def is_devanagari_noise_line(line: str) -> bool:
    """True if line is garbled Devanagari OCR (never English/Romanized transliteration)."""
    s = line.strip()
    if not s:
        return False
    # If it clearly contains em-dash synonym glosses, it's word-for-word, not Devanagari
    if re.search(r"[—–]", s) and ";" in s:
        return False
    # Danda pipe or classic garbled trailing danda markers like "II", "13 2A", "UWI", "voll"
    if "|" in s or re.search(r"(?:^|\s)[1lI\[\(\{]{2,}[\dA-Za-z]{0,3}[lI\]\)\}!\s]*$", s):
        return True
    letters = [c for c in s if c.isalpha()]
    if not letters:
        return True
    upper_ratio = sum(1 for c in letters if c.isupper()) / len(letters)
    if upper_ratio >= 0.45 and len(letters) >= 4:
        return True
    # Pure short ASCII noise tokens (e.g. "l", "iN", "LN", "° ow AD Qu", "11")
    if len(s) <= 2 or (len(s) <= 4 and not s.isalpha()):
        return True
    return False


def is_word_for_word_para(para: str) -> bool:
    """True if paragraph is part of the word-for-word synonym gloss block."""
    text = " ".join(l.strip() for l in para.splitlines() if l.strip())
    if not text:
        return False
    if EM_PAIR_RE.search(text) and (";" in text or len(EM_PAIR_RE.findall(text)) >= 2):
        return True
    if text.count(";") >= 2:
        return True
    if re.search(r"[—–]", text) and len(EM_PAIR_RE.findall(text)) >= 1 and ";" in text:
        return True
    return False


def is_prose_translation_para(para: str) -> bool:
    """True if paragraph looks like an English translation sentence (for missing-TRANSLATION verses)."""
    text = " ".join(l.strip() for l in para.splitlines() if l.strip())
    if not text or is_word_for_word_para(para):
        return False
    if re.search(r"[.!?][\"'”’)]?\s*$", text) and len(text.split()) >= 6:
        common = len(re.findall(
            r"\b(the|is|are|was|were|and|of|to|in|that|who|which|he|his|they|their|my|me|you|not|for|with|as|by|from|one|all|this|be|am|i|will)\b",
            text, re.I,
        ))
        return common >= 2
    return False


def is_word_for_word_line(line: str) -> bool:
    """True if an individual OCR line starts or continues the word-for-word synonym gloss."""
    s = line.strip()
    if not s:
        return False
    if EM_PAIR_RE.search(s):
        return True
    if s.count(";") >= 2:
        return True
    if re.search(r"[—–]", s) and (";" in s or "-" in s):
        return True
    return False


def split_sanskrit_buffer(sanskrit_lines: list[str], saw_trans_heading: bool) -> tuple[str, str, str, str]:
    """Split a verse's pre-TRANSLATION OCR lines line-by-line into (transliteration, t_status, word_for_word, w_status)."""
    paras = book_parser.split_into_paragraphs(sanskrit_lines)
    # Remove trailing prose translation paragraphs when TRANSLATION heading was absent
    if not saw_trans_heading:
        while paras and is_prose_translation_para(paras[-1]):
            paras.pop()

    # Flatten back with blank-line markers so we can split strictly at the FIRST word-for-word LINE
    # (critical when OCR has no blank line between transliteration and synonyms, e.g. BG 4.8!)
    flat_lines: list[str] = []
    for p_idx, p in enumerate(paras):
        if p_idx > 0:
            flat_lines.append("")
        flat_lines.extend(l.strip() for l in p.splitlines() if l.strip())

    wfw_line_idx = None
    for idx, line in enumerate(flat_lines):
        if line and is_word_for_word_line(line):
            wfw_line_idx = idx
            break

    if wfw_line_idx is not None:
        pre_lines = flat_lines[:wfw_line_idx]
        wfw_lines = flat_lines[wfw_line_idx:]
    else:
        pre_lines = flat_lines
        wfw_lines = []

    # From pre_lines, strip garbled Devanagari lines at the start
    translit_lines: list[str] = []
    started_translit = False
    for l in pre_lines:
        if not l:
            if started_translit and translit_lines and translit_lines[-1] != "":
                translit_lines.append("")
            continue
        if not started_translit and is_devanagari_noise_line(l):
            continue
        if started_translit and is_devanagari_noise_line(l):
            if len(re.findall(r"[a-z]", l)) <= 1:
                continue
        started_translit = True
        translit_lines.append(l)
    while translit_lines and translit_lines[-1] == "":
        translit_lines.pop()

    translit = "\n".join(translit_lines).strip()

    wfw_paras = book_parser.split_into_paragraphs(wfw_lines)
    wfw_clean = [" ".join(l.strip() for l in p.splitlines() if l.strip()) for p in wfw_paras]
    word_for_word = "\n\n".join(p for p in wfw_clean if p).strip()

    # Honest quality flags
    if not translit:
        t_status = "missing"
    elif len(translit) < 25 or any("|" in l for l in translit.splitlines()):
        t_status = "doubtful"
    else:
        t_status = "ok"

    if not word_for_word:
        w_status = "missing"
    elif not re.search(r"[—–-]", word_for_word) or len(word_for_word) < 20:
        w_status = "doubtful"
    else:
        w_status = "ok"

    return translit, t_status, word_for_word, w_status


def extract_verse_buffers() -> tuple[dict[tuple[int, int, int], dict], dict[int, dict]]:
    """Replay parse.py page scan to collect raw sanskrit buffers and chapter titles verbatim."""
    fixes = book_parser.load_fixes()
    skip_pages = {int(p) for p in fixes.get("skip_pages", [])}
    ocr_files = book_parser.list_ocr_pages()
    page_texts = {pnum: path.read_text(encoding="utf-8") for pnum, path in ocr_files}
    back_start = book_parser.find_back_matter_start(page_texts)
    plate_pages = book_parser.detect_plate_pages(page_texts, back_start)

    chapter_starts: dict[int, int] = {}
    chapter_titles: dict[int, dict] = {}
    for pnum in sorted(page_texts):
        if pnum >= back_start or pnum in plate_pages or pnum in skip_pages or pnum <= 40:
            continue
        lines = [l.strip() for l in page_texts[pnum].splitlines() if l.strip()]
        for idx, l in enumerate(lines[:3]):
            m = book_parser.CHAPTER_RE.match(l)
            if m:
                ch_num = book_parser.CHAPTER_WORDS.get(m.group(1).upper())
                if ch_num and ch_num not in chapter_starts:
                    chapter_starts[ch_num] = pnum
                    title_lines = []
                    for tl in lines[idx + 1 :]:
                        if book_parser.TEXT_RE.match(tl):
                            break
                        title_lines.append(tl)
                    raw_title = " ".join(title_lines).strip()
                    # Only tidy obvious OCR hyphen-space/double-dash artifacts in chapter headings
                    clean_title = raw_title.replace("-—", "—").replace("Sankhya- yoga", "Sankhya-yoga")
                    clean_title = re.sub(r"\s+", " ", clean_title)
                    chapter_titles[ch_num] = {
                        "chapter": ch_num,
                        "title": clean_title,
                        "pdf_page_start": pnum,
                    }
                    break

    ch1_start = chapter_starts[1]
    opener_pages = set(chapter_starts.values())
    buffers: dict[tuple[int, int, int], dict] = {}
    current_chapter = 0
    current: dict | None = None
    state = "idle"
    in_colophon = False

    def flush():
        nonlocal current, state
        if current is None:
            return
        key = (current["chapter"], current["verse_start"], current["verse_end"])
        buffers[key] = current
        current = None
        state = "idle"

    for pnum in sorted(page_texts):
        if pnum < ch1_start or pnum >= back_start or pnum in plate_pages or pnum in skip_pages:
            continue
        raw_lines = book_parser.apply_line_replacements(
            pnum, page_texts[pnum].splitlines(), fixes
        )
        is_opener = pnum in opener_pages
        lines = book_parser.strip_page_chrome(raw_lines, is_opener=is_opener)

        if is_opener:
            for ch_num, sp in chapter_starts.items():
                if sp == pnum:
                    flush()
                    current_chapter = ch_num
                    in_colophon = False
                    break

        for line in lines:
            s = line.strip()
            if book_parser.COLOPHON_RE.match(s):
                in_colophon = True
                continue
            if in_colophon:
                continue
            if current_chapter and is_opener and state == "idle":
                if not book_parser.TEXT_RE.match(s):
                    continue
            m_text = book_parser.TEXT_RE.match(s)
            if m_text:
                flush()
                vs = int(m_text.group(1))
                ve = int(m_text.group(2)) if m_text.group(2) else vs
                current = {
                    "chapter": current_chapter,
                    "verse_start": vs,
                    "verse_end": ve,
                    "sanskrit_lines": [],
                    "sanskrit_pages": [],
                    "saw_trans_heading": False,
                    "pdf_page_start": pnum,
                }
                state = "sanskrit"
                continue
            if current is None:
                continue
            if book_parser.TRANS_RE.match(s):
                current["saw_trans_heading"] = True
                state = "translation"
                continue
            if book_parser.PURPORT_RE.match(s):
                state = "purport"
                continue
            if state == "sanskrit":
                current["sanskrit_lines"].append(line)
                if s and pnum not in current["sanskrit_pages"]:
                    current["sanskrit_pages"].append(pnum)

    flush()
    return buffers, chapter_titles


def main() -> int:
    printed_pages = json.loads(PRINTED_PAGES_PATH.read_text(encoding="utf-8"))
    verse_records = [
        json.loads(line)
        for line in VERSES_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    verses = [r for r in verse_records if r.get("type") == "verse"]
    buffers, chapter_titles = extract_verse_buffers()

    # 1. Build data/translit.json
    translit_out: dict[str, dict] = {}
    t_stats = {"ok": 0, "doubtful": 0, "missing": 0}
    w_stats = {"ok": 0, "doubtful": 0, "missing": 0}
    existing_crops = 0

    for rec in verses:
        ch, vs, ve = rec["chapter"], rec["verse_start"], rec["verse_end"]
        key = (ch, vs, ve)
        label = f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"
        buf = buffers.get(key)
        if buf:
            translit, t_status, wfw, w_status = split_sanskrit_buffer(
                buf["sanskrit_lines"], buf["saw_trans_heading"]
            )
            sk_pages = buf["sanskrit_pages"] or [rec["pdf_page_start"]]
        else:
            translit, t_status, wfw, w_status = "", "missing", "", "missing"
            sk_pages = [rec["pdf_page_start"]]

        t_stats[t_status] += 1
        w_stats[w_status] += 1

        crop_name = f"{ch}_{vs}.png"
        has_crop = (CROPS_DIR / crop_name).is_file()
        if has_crop:
            existing_crops += 1

        ps, pe = rec["pdf_page_start"], rec["pdf_page_end"]
        translit_out[label] = {
            "chapter": ch,
            "verse_start": vs,
            "verse_end": ve,
            "label": f"BG {label}",
            "transliteration": translit,
            "transliteration_status": t_status,
            "word_for_word": wfw,
            "word_for_word_status": w_status,
            "pdf_page_start": ps,
            "pdf_page_end": pe,
            "sanskrit_pdf_pages": sk_pages,
            "printed_page_start": printed_pages.get(str(ps)),
            "printed_page_end": printed_pages.get(str(pe)),
            "crop_file": f"/shlokas/{crop_name}" if has_crop else None,
            "crop_status": "ok" if has_crop else "missing",
        }

    atomic_write_json(TRANSLIT_PATH, translit_out)
    print(f"Wrote {TRANSLIT_PATH}: {len(translit_out)} verses")
    print(f"  transliteration: {t_stats}")
    print(f"  word_for_word  : {w_stats}")
    print(f"  existing crops : {existing_crops}/{len(translit_out)}")

    # 2. Build data/book_info.json
    speaker_counts: dict[str, int] = {}
    speaker_re = re.compile(
        r"^(Dhrtarastra|Sa[nf]i?jaya|Sanjaya|Arjuna|The Blessed Lord)\s+said:", re.I
    )
    chapters_list = []
    total_verses = 0
    for ch in range(1, 19):
        ch_recs = [r for r in verses if r["chapter"] == ch]
        distinct = {
            v for r in ch_recs for v in range(r["verse_start"], r["verse_end"] + 1)
        }
        v_count = len(distinct)
        total_verses += v_count
        ps = min(r["pdf_page_start"] for r in ch_recs)
        pe = max(r["pdf_page_end"] for r in ch_recs)
        for r in ch_recs:
            tr_txt = r.get("translation", "").strip()
            m = speaker_re.match(tr_txt)
            if m:
                sp = m.group(1).lower()
                if "blessed lord" in sp:
                    name = "Krishna (The Supreme Personality of Godhead)"
                elif "dhrt" in sp:
                    name = "Dhrtarastra"
                elif sp.startswith("sa"):
                    name = "Sanjaya"
                else:
                    name = "Arjuna"
                speaker_counts[name] = speaker_counts.get(name, 0) + 1
            elif re.match(r"^(?:Safijaya|Safi?jaya|Sanjaya|Saftjaya)\s+said:", tr_txt, re.I):
                speaker_counts["Sanjaya"] = speaker_counts.get("Sanjaya", 0) + 1
            elif re.search(r"\b(said:)\s*", tr_txt[:35], re.I):
                # Catch any OCR variant of the 4 speakers at the start of translation
                prefix = tr_txt[:35].lower()
                if "sanj" in prefix or "safij" in prefix or "sarij" in prefix or "saij" in prefix:
                    speaker_counts["Sanjaya"] = speaker_counts.get("Sanjaya", 0) + 1
                elif "dhrt" in prefix:
                    speaker_counts["Dhrtarastra"] = speaker_counts.get("Dhrtarastra", 0) + 1
                elif "arjun" in prefix:
                    speaker_counts["Arjuna"] = speaker_counts.get("Arjuna", 0) + 1
                elif "blessed lord" in prefix:
                    name = "Krishna (The Supreme Personality of Godhead)"
                    speaker_counts[name] = speaker_counts.get(name, 0) + 1
        chapters_list.append({
            "chapter": ch,
            "title": chapter_titles[ch]["title"],
            "verse_count": v_count,
            "record_count": len(ch_recs),
            "pdf_page_start": ps,
            "pdf_page_end": pe,
            "printed_page_start": printed_pages.get(str(ps)),
            "printed_page_end": printed_pages.get(str(pe)),
        })

    book_info = {
        "title": "Bhagavad-gita As It Is",
        "edition": "1972 Complete Edition",
        "author": "His Divine Grace A.C. Bhaktivedanta Swami Prabhupada",
        "total_chapters": len(chapters_list),
        "total_verses": total_verses,
        "total_verse_records": len(verses),
        "speakers": [
            {"name": name, "speeches": count}
            for name, count in sorted(speaker_counts.items(), key=lambda x: -x[1])
        ],
        "chapters": chapters_list,
    }
    atomic_write_json(BOOK_INFO_PATH, book_info)
    print(f"Wrote {BOOK_INFO_PATH}: {len(chapters_list)} chapters, {total_verses} verses")
    print(f"  speakers: {book_info['speakers']}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
