"""Build persistent ChromaDB (cosine) and BM25 indexes from data/verses.jsonl."""

import argparse
import json
import os
from pathlib import Path
import pickle
import re
import time
import unicodedata

import chromadb
from rank_bm25 import BM25Okapi
from sentence_transformers import SentenceTransformer

BASE_DIR = Path(__file__).resolve().parent
VERSES_PATH = BASE_DIR / "data" / "verses.jsonl"
CHROMA_DIR = BASE_DIR / "data" / "chroma"
BM25_PATH = BASE_DIR / "data" / "bm25.pkl"
COLLECTION_NAME = "gita"
MODEL_NAME = "BAAI/bge-base-en-v1.5"
CHUNK_WORDS = 250
CHUNK_OVERLAP = 40
EMBED_BATCH_SIZE = 32
DB_BATCH_SIZE = 256

# Map common anglicized/variant spellings to the transliteration used in the book
SPELLING_MAP = {
    "krishna": "krsna",
    "krishnas": "krsnas",
    "vishnu": "visnu",
    "shiva": "siva",
    "bhishma": "bhisma",
    "dhritarashtra": "dhrtarastra",
    "dhritharashtra": "dhrtarastra",
    "kurukshetra": "kuruksetra",
    "vrindavana": "vrndavana",
    "vrindavan": "vrndavana",
    "kshetra": "ksetra",
    "sanyasa": "sannyasa",
    "sanyasi": "sannyasi",
    "yagna": "yajna",
    "moksha": "moksa",
    "ishvara": "isvara",
    "prakriti": "prakrti",
    "shastra": "sastra",
    "shastras": "sastras",
    "brahmin": "brahmana",
    "geeta": "gita",
    "sanjay": "sanjaya",
    "bhagavadgita": "bhagavad gita",
}

_HYPHEN_SPLIT_RE = re.compile(r"([A-Za-z]+)-\s+([a-z]+)")
_WORD_RE = re.compile(r"[a-z0-9]+")


def strip_diacritics(text: str) -> str:
    """Remove combining Unicode diacritics (e.g. Kṛṣṇa -> Krsna)."""
    decomposed = unicodedata.normalize("NFKD", text)
    return "".join(ch for ch in decomposed if not unicodedata.combining(ch))


def normalize_text(text: str) -> str:
    """Lowercase, strip diacritics, and unify common Sanskrit spellings."""
    cleaned = strip_diacritics(text).lower()
    return re.sub(
        r"\b[a-z]+\b", lambda m: SPELLING_MAP.get(m.group(0), m.group(0)), cleaned
    )


def stem_word(word: str) -> str:
    """Light, general-purpose English stemmer (e.g. descends->descend, fruits->fruit)."""
    w = word
    if len(w) <= 3:
        return w
    if w.endswith("ies") and len(w) > 4:
        w = w[:-3] + "y"
    elif w.endswith("ing") and len(w) > 5:
        w = w[:-3]
        if len(w) > 3 and w[-1] == w[-2] and w[-1] not in "lsz":
            w = w[:-1]
    elif w.endswith("ed") and len(w) > 4:
        w = w[:-2]
        if len(w) > 3 and w[-1] == w[-2] and w[-1] not in "lsz":
            w = w[:-1]
    elif w.endswith(("shes", "ches", "xes", "zes", "sses", "oes")) and len(w) > 4:
        w = w[:-2]
    elif w.endswith("s") and not w.endswith(("ss", "us", "is")) and len(w) > 3:
        w = w[:-1]
    if w.endswith("e") and len(w) > 4 and not w.endswith(("ee", "oe", "ye")):
        w = w[:-1]
    return w


def tokenize_bm25(text: str) -> list[str]:
    """Tokenize and stem normalized text for BM25 indexing and querying."""
    return [stem_word(tok) for tok in _WORD_RE.findall(normalize_text(text))]


def build_hyphen_vocab(records: list[dict]) -> tuple[set[str], set[str]]:
    """Collect inline hyphenated compounds and plain words from the corpus."""
    hyphenated: set[str] = set()
    plain: set[str] = set()
    hy_inline_re = re.compile(r"\b([a-z]+-[a-z]+)\b")
    word_re = re.compile(r"\b([a-z]+)\b")
    for rec in records:
        text = (
            rec.get("text", "")
            if rec.get("type") == "front_matter"
            else f"{rec.get('translation', '')} {rec.get('purport', '')}"
        ).lower()
        hyphenated.update(hy_inline_re.findall(text))
        plain.update(word_re.findall(text))
    return hyphenated, plain


def rejoin_hyphens(text: str, hyphenated: set[str], plain: set[str]) -> str:
    """Rejoin line-break hyphens in the indexed copy only, keeping true compounds."""
    def _replace(match: re.Match) -> str:
        left, right = match.group(1), match.group(2)
        comp = f"{left.lower()}-{right.lower()}"
        joined = f"{left.lower()}{right.lower()}"
        if comp in hyphenated and joined not in plain:
            return f"{left}-{right}"
        return f"{left}{right}"

    return _HYPHEN_SPLIT_RE.sub(_replace, text)


def chunk_words(
    text: str, chunk_size: int = CHUNK_WORDS, overlap: int = CHUNK_OVERLAP
) -> list[str]:
    """Split text into overlapping word chunks."""
    words = text.split()
    if not words:
        return []
    if len(words) <= chunk_size:
        return [" ".join(words)]
    step = chunk_size - overlap
    chunks: list[str] = []
    start = 0
    while start < len(words):
        end = start + chunk_size
        chunks.append(" ".join(words[start:end]))
        if end >= len(words):
            break
        start += step
    return chunks


def build_chunks(records: list[dict]) -> list[dict]:
    """Create translation, purport, and front_matter chunks with metadata."""
    hyphenated, plain = build_hyphen_vocab(records)
    chunks: list[dict] = []

    for rec in records:
        rtype = rec.get("type")
        ps = int(rec["pdf_page_start"])
        pe = int(rec["pdf_page_end"])

        if rtype == "front_matter":
            title = rec["title"]
            slug = re.sub(r"[^a-z0-9]+", "_", title.lower()).strip("_")
            clean_text = rejoin_hyphens(rec["text"], hyphenated, plain)
            for idx, part in enumerate(chunk_words(clean_text)):
                chunks.append({
                    "id": f"fm_{slug}_{idx:02d}",
                    "text": part,
                    "metadata": {
                        "chunk_type": "front_matter",
                        "chapter": 0,
                        "verse_start": 0,
                        "verse_end": 0,
                        "title": title,
                        "chunk_index": idx,
                        "pdf_page_start": ps,
                        "pdf_page_end": pe,
                    },
                })
            continue

        ch = int(rec["chapter"])
        vs = int(rec["verse_start"])
        ve = int(rec["verse_end"])
        base = f"v_{ch:02d}_{vs:02d}_{ve:02d}"

        trans = rejoin_hyphens(rec.get("translation", "").strip(), hyphenated, plain)
        if trans:
            chunks.append({
                "id": f"{base}_t",
                "text": trans,
                "metadata": {
                    "chunk_type": "translation",
                    "chapter": ch,
                    "verse_start": vs,
                    "verse_end": ve,
                    "title": "",
                    "chunk_index": 0,
                    "pdf_page_start": ps,
                    "pdf_page_end": pe,
                },
            })

        purp = rejoin_hyphens(rec.get("purport", "").strip(), hyphenated, plain)
        if purp:
            for idx, part in enumerate(chunk_words(purp)):
                chunks.append({
                    "id": f"{base}_p{idx:02d}",
                    "text": part,
                    "metadata": {
                        "chunk_type": "purport",
                        "chapter": ch,
                        "verse_start": vs,
                        "verse_end": ve,
                        "title": "",
                        "chunk_index": idx,
                        "pdf_page_start": ps,
                        "pdf_page_end": pe,
                    },
                })

    return chunks


def atomic_write_pickle(target: Path, payload: dict) -> None:
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    try:
        with tmp.open("wb") as f:
            pickle.dump(payload, f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, target)
    except Exception:
        if tmp.exists():
            tmp.unlink(missing_ok=True)
        raise


def main() -> int:
    parser = argparse.ArgumentParser(description="Build ChromaDB and BM25 indexes")
    parser.add_argument(
        "--bm25-only",
        action="store_true",
        help="Rebuild only data/bm25.pkl without re-embedding into ChromaDB",
    )
    args = parser.parse_args()

    t0 = time.perf_counter()
    if not VERSES_PATH.is_file():
        raise FileNotFoundError(f"Missing {VERSES_PATH}")

    records = [
        json.loads(line)
        for line in VERSES_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    chunks = build_chunks(records)
    counts = {
        "translation": sum(1 for c in chunks if c["metadata"]["chunk_type"] == "translation"),
        "purport": sum(1 for c in chunks if c["metadata"]["chunk_type"] == "purport"),
        "front_matter": sum(1 for c in chunks if c["metadata"]["chunk_type"] == "front_matter"),
    }
    print(
        f"Prepared {len(chunks)} chunks "
        f"(translation={counts['translation']}, purport={counts['purport']}, "
        f"front_matter={counts['front_matter']})"
    )

    ids = [c["id"] for c in chunks]
    metadatas = [c["metadata"] for c in chunks]
    texts = [c["text"] for c in chunks]

    client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    if args.bm25_only:
        collection = client.get_collection(COLLECTION_NAME)
        chroma_count = collection.count()
        print(f"--bm25-only: keeping existing ChromaDB '{COLLECTION_NAME}' (count={chroma_count})")
        if chroma_count != len(chunks):
            raise RuntimeError(f"Chroma count mismatch: {chroma_count} != {len(chunks)}")
    else:
        print(f"Loading embedding model: {MODEL_NAME}")
        model = SentenceTransformer(MODEL_NAME)
        print("Embedding chunks (normalized)...")
        embeddings = model.encode(
            texts,
            batch_size=EMBED_BATCH_SIZE,
            normalize_embeddings=True,
            show_progress_bar=True,
        )

        CHROMA_DIR.mkdir(parents=True, exist_ok=True)
        existing = [c.name for c in client.list_collections()]
        if COLLECTION_NAME in existing:
            print(f"Deleting existing collection '{COLLECTION_NAME}' for clean rebuild...")
            client.delete_collection(COLLECTION_NAME)

        collection = client.create_collection(
            name=COLLECTION_NAME,
            metadata={"hnsw:space": "cosine"},
        )

        emb_list = embeddings.tolist()
        for start in range(0, len(chunks), DB_BATCH_SIZE):
            end = start + DB_BATCH_SIZE
            collection.add(
                ids=ids[start:end],
                documents=texts[start:end],
                metadatas=metadatas[start:end],
                embeddings=emb_list[start:end],
            )

        final_count = collection.count()
        print(f"ChromaDB '{COLLECTION_NAME}' count: {final_count} (expected {len(chunks)})")
        if final_count != len(chunks):
            raise RuntimeError(f"Chroma count mismatch: {final_count} != {len(chunks)}")

    print("Building BM25 index (stemmed)...")
    tokenized = [tokenize_bm25(t) for t in texts]
    bm25 = BM25Okapi(tokenized)
    atomic_write_pickle(
        BM25_PATH,
        {
            "bm25": bm25,
            "chunk_ids": ids,
            "metadatas": metadatas,
            "texts": texts,
        },
    )
    elapsed = time.perf_counter() - t0
    print(f"Saved BM25 index: {BM25_PATH} ({len(ids)} chunks)")
    print(f"Done in {elapsed:.1f}s")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
