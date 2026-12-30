"""Validate data/verses.jsonl against expected Bhagavad-gita verse counts."""

import json
from pathlib import Path
import re

VERSES_PATH = Path("data/verses.jsonl")

EXPECTED = {
    1: 46, 2: 72, 3: 43, 4: 42, 5: 29, 6: 47, 7: 30, 8: 28, 9: 34,
    10: 42, 11: 55, 12: 20, 13: 35, 14: 27, 15: 20, 16: 24, 17: 28, 18: 78,
}

MAX_TRANSLATION_CHARS = 1500
MAX_PURPORT_CHARS = 12000
BACK_MATTER_PAGE = 905


def verse_label(rec: dict) -> str:
    ch, vs, ve = rec["chapter"], rec["verse_start"], rec["verse_end"]
    return f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"


def main() -> int:
    if not VERSES_PATH.is_file():
        print(f"ERROR: {VERSES_PATH} not found.")
        return 1

    records = [
        json.loads(line)
        for line in VERSES_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    front = [r for r in records if r.get("type") == "front_matter"]
    verses = [r for r in records if r.get("type") == "verse"]

    print(f"Total records: {len(records)} (front_matter={len(front)}, verse_records={len(verses)})")
    print("\n=== FRONT MATTER ===")
    for r in front:
        print(
            f"  {r['title']}: pages {r['pdf_page_start']}-{r['pdf_page_end']} "
            f"({len(r['text'])} chars)"
        )

    by_ch: dict[int, list[dict]] = {ch: [] for ch in EXPECTED}
    for r in verses:
        by_ch.setdefault(r["chapter"], []).append(r)

    print("\n=== CHAPTER COVERAGE ===")
    total_exp = sum(EXPECTED.values())
    total_cov = 0
    missing_all = []
    dups_all = []
    out_of_range = []
    empty_trans = []
    no_purport = []
    long_trans = []
    long_purport = []
    back_leak = []
    gl_leak = []

    for ch in range(1, 19):
        exp = EXPECTED[ch]
        seen: dict[int, list[dict]] = {}
        recs = by_ch.get(ch, [])
        for r in recs:
            ps, pe = r["pdf_page_start"], r["pdf_page_end"]
            lbl = verse_label(r)
            tr = r["translation"]
            pu = r["purport"]

            if not tr.strip():
                empty_trans.append((lbl, ps, pe))
            if not pu.strip():
                no_purport.append((lbl, ps, pe))
            if len(tr) > MAX_TRANSLATION_CHARS:
                long_trans.append((lbl, len(tr), ps, pe))
            if len(pu) > MAX_PURPORT_CHARS:
                long_purport.append((lbl, len(pu), ps, pe))
            if pe >= BACK_MATTER_PAGE or re.search(r"\b(Appendixes|Picture Index)\b", tr + "\n" + pu):
                back_leak.append((lbl, ps, pe))
            # Check for likely word-for-word synonym leak inside translation/purport
            if len(re.findall(r"\w—[A-Za-z][^;]{0,40};", tr)) >= 3:
                gl_leak.append((lbl, "translation", ps, pe))
            if len(re.findall(r"\w—[A-Za-z][^;]{0,40};", pu)) >= 3:
                gl_leak.append((lbl, "purport", ps, pe))

            for v in range(r["verse_start"], r["verse_end"] + 1):
                if v < 1 or v > exp:
                    out_of_range.append((ch, v, ps, pe))
                seen.setdefault(v, []).append(r)

        cov = len([v for v in seen if 1 <= v <= exp])
        total_cov += cov
        miss = sorted(set(range(1, exp + 1)) - set(seen))
        dups = {v: rs for v, rs in sorted(seen.items()) if len(rs) > 1}
        for v in miss:
            missing_all.append((ch, v))
        for v, rs in dups.items():
            dups_all.append((ch, v, rs))

        status = "OK" if (not miss and not dups) else f"miss={miss} dup={list(dups)}"
        print(f"  Ch {ch:2d}: exp={exp:2d} covered={cov:2d} records={len(recs):2d} | {status}")

    print(f"\nTotal verses covered: {total_cov}/{total_exp}")

    print(f"\n=== MISSING VERSES ({len(missing_all)}) ===")
    for ch, v in missing_all:
        print(f"  {ch}.{v}")

    print(f"\n=== OUT-OF-RANGE VERSES ({len(out_of_range)}) ===")
    for ch, v, ps, pe in out_of_range:
        print(f"  {ch}.{v} (p{ps}-p{pe})")

    print(f"\n=== DUPLICATE / OVERLAPPING VERSES ({len(dups_all)}) ===")
    for ch, v, rs in dups_all:
        locs = ", ".join(f"{verse_label(r)} [p{r['pdf_page_start']}-p{r['pdf_page_end']}]" for r in rs)
        print(f"  {ch}.{v}: {locs}")

    print(f"\n=== EMPTY TRANSLATION — ERROR ({len(empty_trans)}) ===")
    for lbl, ps, pe in empty_trans:
        print(f"  {lbl} (p{ps}-p{pe})")

    print(f"\n=== NO PURPORT IN BOOK — INFO ({len(no_purport)}) ===")
    for lbl, ps, pe in no_purport:
        print(f"  {lbl} (p{ps}-p{pe})")

    print(f"\n=== SUSPICIOUSLY LONG TRANSLATION > {MAX_TRANSLATION_CHARS} chars ({len(long_trans)}) ===")
    for lbl, n, ps, pe in long_trans:
        print(f"  {lbl}: {n} chars (p{ps}-p{pe})")

    print(f"\n=== SUSPICIOUSLY LONG PURPORT > {MAX_PURPORT_CHARS} chars ({len(long_purport)}) ===")
    for lbl, n, ps, pe in long_purport:
        print(f"  {lbl}: {n} chars (p{ps}-p{pe})")

    print(f"\n=== BACK-MATTER LEAKAGE CHECK ({len(back_leak)}) ===")
    for lbl, ps, pe in back_leak:
        print(f"  {lbl} (p{ps}-p{pe})")

    print(f"\n=== POSSIBLE SYNONYM LEAKAGE ({len(gl_leak)}) ===")
    for lbl, field, ps, pe in gl_leak:
        print(f"  {lbl} [{field}] (p{ps}-p{pe})")

    errors = len(missing_all) + len(out_of_range) + len(dups_all) + len(empty_trans) + len(back_leak)
    print(f"\nSummary: errors={errors} (info: no_purport={len(no_purport)}, long_trans={len(long_trans)}, long_purport={len(long_purport)}, syn_leak={len(gl_leak)})")
    return 1 if errors else 0


if __name__ == "__main__":
    raise SystemExit(main())
