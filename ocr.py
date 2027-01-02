"""OCR script for Bhagavad-gita As It Is (3 scanned PDF parts -> continuous page TXT files)."""

import argparse
from datetime import datetime
import json
import os
from pathlib import Path
import shutil
import sys
import time

from PIL import Image
import pymupdf
import pytesseract

DEFAULT_WIN_TESSERACT = Path(r"C:\Program Files\Tesseract-OCR\tesseract.exe")
PDF_PARTS = ["data/part_01.pdf", "data/part_02.pdf", "data/part_03.pdf"]
OUT_DIR = Path("data/ocr")
PAGE_MAP_PATH = Path("data/page_map.json")
ERROR_LOG_PATH = Path("data/ocr_errors.log")
DPI = 300


def resolve_tesseract_cmd() -> str | None:
    """Return an optional Tesseract binary path (env var -> PATH -> Windows default)."""
    env_cmd = os.getenv("TESSERACT_CMD", "").strip()
    if env_cmd:
        return env_cmd if Path(env_cmd).is_file() else shutil.which(env_cmd)
    found = shutil.which("tesseract")
    if found:
        return found
    if os.name == "nt" and DEFAULT_WIN_TESSERACT.is_file():
        return str(DEFAULT_WIN_TESSERACT)
    return None


def atomic_write_text(target: Path, content: str) -> None:
    """Write UTF-8 text atomically so interrupted runs never leave partial files."""
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    try:
        with tmp.open("w", encoding="utf-8", newline="") as f:
            f.write(content)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, target)
    except Exception:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise


def build_page_map(pdf_parts: list[str]) -> tuple[dict[str, dict], int]:
    """Count pages across all PDF parts and return continuous page map + total pages."""
    page_map: dict[str, dict] = {}
    continuous = 0
    for pdf_path in pdf_parts:
        path = Path(pdf_path)
        if not path.is_file():
            raise FileNotFoundError(f"Missing PDF file: {pdf_path}")
        with pymupdf.open(path) as doc:
            count = len(doc)
        start = continuous + 1
        end = continuous + count
        print(f"{pdf_path}: {count} pages (continuous {start}-{end})")
        for pdf_page in range(1, count + 1):
            continuous += 1
            page_map[str(continuous)] = {"pdf": pdf_path, "pdf_page": pdf_page}
    print(f"Total pages: {continuous}")
    return page_map, continuous


def parse_pages_arg(spec: str | None, total_pages: int) -> list[int]:
    """Parse --pages (e.g. '508-527', '508', '1-5,508-527') into sorted unique ints."""
    if not spec:
        return list(range(1, total_pages + 1))
    pages: set[int] = set()
    for part in spec.split(","):
        token = part.strip()
        if not token:
            raise ValueError(f"Empty token in --pages: {spec!r}")
        if "-" in token:
            bounds = token.split("-", 1)
            start, end = int(bounds[0].strip()), int(bounds[1].strip())
            if start < 1 or end > total_pages or start > end:
                raise ValueError(
                    f"Range {token!r} out of bounds (valid: 1-{total_pages})"
                )
            pages.update(range(start, end + 1))
        else:
            num = int(token)
            if num < 1 or num > total_pages:
                raise ValueError(
                    f"Page {num} out of bounds (valid: 1-{total_pages})"
                )
            pages.add(num)
    return sorted(pages)


def log_error(page_num: int, pdf_path: str, pdf_page: int, exc: Exception) -> None:
    """Append a failure record to data/ocr_errors.log."""
    ERROR_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    ts = datetime.now().isoformat(timespec="seconds")
    line = f"[{ts}] page={page_num:04d} pdf={pdf_path} pdf_page={pdf_page} error={type(exc).__name__}: {exc}\n"
    with ERROR_LOG_PATH.open("a", encoding="utf-8") as f:
        f.write(line)


def ocr_single_page(page: pymupdf.Page) -> str:
    """Render page at 300 DPI grayscale and return exact Tesseract English OCR text."""
    pix = page.get_pixmap(dpi=DPI, colorspace=pymupdf.csGRAY)
    img = Image.frombytes("L", (pix.width, pix.height), pix.samples)
    return pytesseract.image_to_string(img, lang="eng")


def main() -> int:
    parser = argparse.ArgumentParser(
        description="OCR scanned Bhagavad-gita PDF parts into data/ocr/page_XXXX.txt"
    )
    parser.add_argument(
        "--pages",
        type=str,
        default=None,
        help="Continuous page selection (e.g. 508-527, 508, or 1-5,508-527)",
    )
    args = parser.parse_args()

    tesseract_cmd = resolve_tesseract_cmd()
    if not tesseract_cmd:
        print(
            "ERROR: Tesseract not found. Install it (e.g. `sudo apt install tesseract-ocr` "
            "on Linux) or set the TESSERACT_CMD environment variable.",
            file=sys.stderr,
        )
        return 1
    pytesseract.pytesseract.tesseract_cmd = tesseract_cmd

    page_map, total_pages = build_page_map(PDF_PARTS)
    atomic_write_text(PAGE_MAP_PATH, json.dumps(page_map, indent=2) + "\n")
    print(f"Saved page map: {PAGE_MAP_PATH} ({len(page_map)} entries)")

    target_pages = parse_pages_arg(args.pages, total_pages)
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    done = skipped = failed = 0
    t_all = time.perf_counter()
    open_docs: dict[str, pymupdf.Document] = {}

    try:
        total_sel = len(target_pages)
        for idx, page_num in enumerate(target_pages, start=1):
            entry = page_map[str(page_num)]
            pdf_path = entry["pdf"]
            pdf_page = entry["pdf_page"]
            out_path = OUT_DIR / f"page_{page_num:04d}.txt"

            if out_path.exists():
                skipped += 1
                print(
                    f"[{idx}/{total_sel}] page {page_num:04d} "
                    f"({pdf_path} p.{pdf_page}) ... skipped (exists)"
                )
                continue

            t0 = time.perf_counter()
            try:
                doc = open_docs.get(pdf_path)
                if doc is None:
                    doc = pymupdf.open(pdf_path)
                    open_docs[pdf_path] = doc
                text = ocr_single_page(doc[pdf_page - 1])
                atomic_write_text(out_path, text)
                elapsed = time.perf_counter() - t0
                done += 1
                print(
                    f"[{idx}/{total_sel}] page {page_num:04d} "
                    f"({pdf_path} p.{pdf_page}) ... done ({elapsed:.1f}s, {len(text)} chars)"
                )
            except Exception as exc:
                failed += 1
                log_error(page_num, pdf_path, pdf_page, exc)
                print(
                    f"[{idx}/{total_sel}] page {page_num:04d} "
                    f"({pdf_path} p.{pdf_page}) ... FAILED ({type(exc).__name__}: {exc})"
                )
    finally:
        for doc in open_docs.values():
            doc.close()

    total_elapsed = time.perf_counter() - t_all
    print(
        f"Summary: done={done}, skipped={skipped}, failed={failed}, "
        f"elapsed={total_elapsed:.1f}s"
    )
    return 1 if failed else 0


if __name__ == "__main__":
    raise SystemExit(main())
