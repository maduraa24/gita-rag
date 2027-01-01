"""Crop Devanagari shloka blocks from scanned PDFs into data/shloka_crops/{ch}_{vs}.png."""

import json
import os
from pathlib import Path
import re
import time

import numpy as np
from PIL import Image
import pymupdf

PAGE_MAP_PATH = Path("data/page_map.json")
TRANSLIT_PATH = Path("data/translit.json")
CROPS_DIR = Path("data/shloka_crops")
DPI = 220

# Preserve the 30 original curated crops shipped with the repo
CURATED_FILES = {
    "1_1.png", "2_7.png", "2_13.png", "2_14.png", "2_20.png", "2_22.png", "2_27.png",
    "2_47.png", "2_62.png", "2_63.png", "3_21.png", "3_27.png", "4_7.png", "4_8.png",
    "4_34.png", "5_18.png", "6_5.png", "6_26.png", "7_7.png", "7_14.png", "8_5.png",
    "9_22.png", "9_26.png", "9_34.png", "10_8.png", "11_32.png", "12_13.png",
    "14_26.png", "15_15.png", "18_66.png",
}

_TEXT_HDR_RE = re.compile(r"^\s*TE[XY]?TS?\s*([0-9IlOSB]+)(?:\s*[-–—]\s*([0-9IlOSB]+))?", re.I)


def _norm_num(s: str) -> int | None:
    s = s.translate(str.maketrans({"I": "1", "l": "1", "O": "0", "S": "5", "B": "8"}))
    return int(s) if s.isdigit() else None


def _find_text_header_y1(page: pymupdf.Page, v_start: int, v_end: int) -> float | None:
    pw = page.rect.width
    blocks = sorted(page.get_text("blocks"), key=lambda b: (b[1], b[0]))
    for b in blocks:
        if b[2] <= 35 or b[0] >= pw - 35:
            continue
        txt = b[4].strip()
        if not txt or len(txt) > 30:
            continue
        # Skip running header near top (contains ']')
        if "]" in txt:
            continue
        m = _TEXT_HDR_RE.match(txt)
        if m:
            n1 = _norm_num(m.group(1))
            if n1 == v_start:
                return float(b[3])
    return None


def _extract_devanagari_rgba(
    gray_img: Image.Image,
    is_grouped: bool,
    target: Path,
) -> tuple[str, tuple[int, int]]:
    """Find top Devanagari ink bands, stop before Romanized transliteration, save yellow RGBA."""
    arr = np.array(gray_img, dtype=np.uint8)
    h, w = arr.shape
    bg = float(np.percentile(arr, 92))
    thresh = min(205.0, max(125.0, bg - 42.0))
    ink = np.clip((bg - arr) / max(1.0, bg - (thresh - 70.0)), 0.0, 1.0)
    ink[arr > thresh] = 0.0

    # Group rows with ink into horizontal bands (merging thin matra gaps <= 3px)
    row_counts = (ink > 0.25).sum(axis=1)
    active = row_counts >= 10
    bands = []
    y = 0
    while y < h:
        if not active[y]:
            y += 1
            continue
        y0 = y
        while y < h:
            if active[y]:
                y += 1
            else:
                # look ahead up to 3px for matras/underdots connected to same line
                if y + 3 < h and active[y + 1 : y + 4].any():
                    y += 1
                else:
                    break
        y1 = y
        sub = ink[y0:y1, :]
        ys_b, xs_b = np.where(sub > 0.25)
        if (y1 - y0) >= 14 and len(ys_b) >= 120:
            bw = int(xs_b.max() - xs_b.min())
            cx = float(xs_b.min() + xs_b.max()) / 2.0
            bands.append({
                "y0": y0,
                "y1": y1,
                "bh": y1 - y0,
                "x0": int(xs_b.min()),
                "x1": int(xs_b.max()),
                "bw": bw,
                "cx": cx,
                "density": float((sub > 0.25).mean()),
            })

    if not bands:
        return "missing", (0, 0)

    # Stop right BEFORE the first Romanized transliteration line (or English heading)
    # Devanagari lines are bold/taller and wider than the centered italic transliteration lines.
    kept = [bands[0]]
    max_lines = 10 if is_grouped else 4
    first_w = bands[0]["bw"]
    for b in bands[1:]:
        gap = b["y0"] - kept[-1]["y1"]
        # Large vertical gap (>= 22px at 220dpi) marks the section break to transliteration
        if gap >= 22 and len(kept) >= 2:
            break
        # First band may be speaker line like "sri-bhagavan uvaca" (shorter & centered); keep it + next 2 wide lines
        if len(kept) == 1 and b["bw"] > first_w * 1.15 and gap < 42:
            kept.append(b)
            first_w = max(first_w, b["bw"])
            continue
        # If gap is moderate and this band is noticeably narrower or shorter, it's transliteration
        if len(kept) >= 2 and (b["bw"] < first_w * 0.72 or (gap >= 14 and b["bw"] < first_w * 0.85)):
            break
        # Stop if height is much smaller than Devanagari lines (English/translit line)
        max_bh = max(k["bh"] for k in kept)
        if len(kept) >= 2 and b["bh"] < max_bh * 0.72 and gap >= 10:
            break
        kept.append(b)
        first_w = max(first_w, b["bw"])
        if len(kept) >= max_lines:
            break

    y0 = max(0, kept[0]["y0"] - 6)
    y1 = min(h, kept[-1]["y1"] + 7)
    x0 = max(0, min(k["x0"] for k in kept) - 8)
    x1 = min(w, max(k["x1"] for k in kept) + 9)

    sub = ink[y0:y1, x0:x1]
    alpha = np.clip(sub * 255.0 * 1.25, 0, 255).astype(np.uint8)
    rgba = np.zeros((alpha.shape[0], alpha.shape[1], 4), dtype=np.uint8)
    rgba[:, :, 0] = 255
    rgba[:, :, 1] = 210
    rgba[:, :, 2] = 40
    rgba[:, :, 3] = alpha

    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    Image.fromarray(rgba, mode="RGBA").save(tmp, format="PNG")
    os.replace(tmp, target)

    ch_h, ch_w = alpha.shape
    if ch_w < 120 or ch_h < 35:
        return "doubtful", (ch_w, ch_h)
    if not is_grouped and ch_h > 280:
        return "doubtful", (ch_w, ch_h)
    if is_grouped and ch_h > 620:
        return "doubtful", (ch_w, ch_h)
    return "ok", (ch_w, ch_h)


def main() -> int:
    t0 = time.perf_counter()
    page_map = json.loads(PAGE_MAP_PATH.read_text(encoding="utf-8"))
    translit = json.loads(TRANSLIT_PATH.read_text(encoding="utf-8"))
    CROPS_DIR.mkdir(parents=True, exist_ok=True)

    open_docs: dict[str, pymupdf.Document] = {}
    stats = {"existing": 0, "ok": 0, "doubtful": 0, "missing": 0}

    try:
        for label, info in translit.items():
            ch, vs, ve = info["chapter"], info["verse_start"], info["verse_end"]
            crop_name = f"{ch}_{vs}.png"
            out_path = CROPS_DIR / crop_name
            is_grouped = ve > vs

            # Keep the 30 curated crops untouched
            if crop_name in CURATED_FILES and out_path.is_file():
                info["crop_file"] = f"/shlokas/{crop_name}"
                info["crop_status"] = "ok"
                stats["existing"] += 1
                continue

            # Search pdf_page_start (and adjacent page if needed for bottom-of-page headers)
            hdr_y1 = None
            target_page_obj = None
            for cand_p in (info["pdf_page_start"], info["pdf_page_start"] - 1, info["pdf_page_start"] + 1):
                entry = page_map.get(str(cand_p))
                if not entry:
                    continue
                pdf_path = entry["pdf"]
                doc = open_docs.get(pdf_path)
                if doc is None:
                    doc = pymupdf.open(pdf_path)
                    open_docs[pdf_path] = doc
                pg = doc[entry["pdf_page"] - 1]
                y1 = _find_text_header_y1(pg, vs, ve)
                if y1 is not None:
                    hdr_y1 = y1
                    target_page_obj = pg
                    break

            if target_page_obj is None or hdr_y1 is None:
                out_path.unlink(missing_ok=True)
                info["crop_file"] = None
                info["crop_status"] = "missing"
                stats["missing"] += 1
                continue

            ph, pw = target_page_obj.rect.height, target_page_obj.rect.width
            span_pt = 260 if is_grouped else 135
            rect = pymupdf.Rect(42, max(16, hdr_y1 + 2), pw - 36, min(ph - 12, hdr_y1 + span_pt))
            if rect.height < 22:
                out_path.unlink(missing_ok=True)
                info["crop_file"] = None
                info["crop_status"] = "missing"
                stats["missing"] += 1
                continue

            pix = target_page_obj.get_pixmap(dpi=DPI, colorspace=pymupdf.csGRAY, clip=rect)
            gray = Image.frombytes("L", (pix.width, pix.height), pix.samples)
            status, (cw, ch_h) = _extract_devanagari_rgba(gray, is_grouped, out_path)
            if status == "missing":
                out_path.unlink(missing_ok=True)
                info["crop_file"] = None
                info["crop_status"] = "missing"
            else:
                info["crop_file"] = f"/shlokas/{crop_name}"
                info["crop_status"] = status
            stats[status] += 1
    finally:
        for doc in open_docs.values():
            doc.close()

    tmp = TRANSLIT_PATH.with_name(TRANSLIT_PATH.name + ".tmp")
    with tmp.open("w", encoding="utf-8", newline="\n") as f:
        json.dump(translit, f, ensure_ascii=False, indent=2)
        f.write("\n")
        f.flush()
        os.fsync(f.fileno())
    os.replace(tmp, TRANSLIT_PATH)

    elapsed = time.perf_counter() - t0
    print(f"Crop stats: {stats} | total={sum(stats.values())} | elapsed={elapsed:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
