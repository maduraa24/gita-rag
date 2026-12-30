"""Hybrid retriever (direct verse lookup + BGE vector + BM25 + RRF)."""

import argparse
import json
from pathlib import Path
import pickle
import re

import chromadb
from sentence_transformers import SentenceTransformer

from index import (
    CHROMA_DIR,
    COLLECTION_NAME,
    MODEL_NAME,
    VERSES_PATH,
    normalize_text,
)

BM25_PATH = Path("data/bm25_baseline.pkl")
_WORD_RE = re.compile(r"[a-z0-9]+")


def tokenize_bm25(text: str) -> list[str]:
    """Original unstemmed BM25 tokenizer preserved for baseline comparison."""
    return _WORD_RE.findall(normalize_text(text))

BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "
VECTOR_TOP_K = 20
BM25_TOP_K = 20
RRF_K = 60
FINAL_VERSES = 6
MAX_PURPORT_CHUNKS = 2

# Direct verse reference patterns (ordered from explicit to bare)
_REF_PATTERNS = [
    re.compile(
        r"\b(?:chapter|ch\.?)\s*(\d{1,2})\s*[,:]?\s*(?:verse|text|v\.?)\s*(\d{1,2})\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:bg\.?|bhagavad[-\s]*g[iī]ta|g[iī]ta)\s*(\d{1,2})\s*[.:]\s*(\d{1,2})\b",
        re.IGNORECASE,
    ),
    re.compile(r"\b(\d{1,2})\s*[.:]\s*(\d{1,2})\b"),
]

_CACHE: dict = {}


def parse_verse_ref(query: str) -> tuple[int, int] | None:
    """Return (chapter, verse) if the query names a valid BG verse, else None."""
    for pat in _REF_PATTERNS:
        m = pat.search(query)
        if m:
            ch, v = int(m.group(1)), int(m.group(2))
            if 1 <= ch <= 18 and 1 <= v <= 78:
                return ch, v
    return None


def _load_resources() -> dict:
    if _CACHE:
        return _CACHE
    if not VERSES_PATH.is_file():
        raise FileNotFoundError(f"Missing {VERSES_PATH}")
    if not BM25_PATH.is_file():
        raise FileNotFoundError(f"Missing {BM25_PATH}. Run index.py first.")

    records = [
        json.loads(line)
        for line in VERSES_PATH.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    verse_by_key: dict[tuple[int, int, int], dict] = {}
    for rec in records:
        if rec.get("type") == "verse":
            key = (int(rec["chapter"]), int(rec["verse_start"]), int(rec["verse_end"]))
            verse_by_key[key] = rec

    with BM25_PATH.open("rb") as f:
        bm25_data = pickle.load(f)

    client = chromadb.PersistentClient(path=str(CHROMA_DIR))
    collection = client.get_collection(COLLECTION_NAME)
    model = SentenceTransformer(MODEL_NAME)

    # Index chunk lookup by ID from bm25 payload (contains indexed hyphen-rejoined text)
    chunk_by_id = {
        cid: {"id": cid, "text": txt, "metadata": meta}
        for cid, txt, meta in zip(
            bm25_data["chunk_ids"], bm25_data["texts"], bm25_data["metadatas"]
        )
    }

    _CACHE.update({
        "verse_by_key": verse_by_key,
        "bm25": bm25_data["bm25"],
        "chunk_ids": bm25_data["chunk_ids"],
        "chunk_by_id": chunk_by_id,
        "collection": collection,
        "model": model,
    })
    return _CACHE


def verse_label(ch: int, vs: int, ve: int) -> str:
    return f"{ch}.{vs}" if vs == ve else f"{ch}.{vs}-{ve}"


def _direct_lookup(ch: int, v: int, res: dict) -> dict:
    matches = []
    chunk_by_id = res["chunk_by_id"]
    for key, rec in sorted(res["verse_by_key"].items()):
        rc, vs, ve = key
        if rc == ch and vs <= v <= ve:
            purport_chunks = [
                chunk_by_id[cid]["text"]
                for cid in sorted(chunk_by_id)
                if chunk_by_id[cid]["metadata"]["chunk_type"] == "purport"
                and (
                    chunk_by_id[cid]["metadata"]["chapter"],
                    chunk_by_id[cid]["metadata"]["verse_start"],
                    chunk_by_id[cid]["metadata"]["verse_end"],
                )
                == key
            ]
            matches.append({
                "label": verse_label(rc, vs, ve),
                "chapter": rc,
                "verse_start": vs,
                "verse_end": ve,
                "pdf_page_start": rec["pdf_page_start"],
                "pdf_page_end": rec["pdf_page_end"],
                "translation": rec["translation"],
                "purport_chunks": purport_chunks,
                "rrf_score": None,
                "signals": ["direct"],
            })
    return {"mode": "direct", "query_ref": f"{ch}.{v}", "verses": matches, "front_matter": []}


def search(query: str, top_verses: int = FINAL_VERSES) -> dict:
    """Search Bhagavad-gita using direct lookup or hybrid vector + BM25 + RRF."""
    res = _load_resources()
    ref = parse_verse_ref(query)
    if ref is not None:
        return _direct_lookup(ref[0], ref[1], res)

    norm_query = normalize_text(query)
    # 1. Vector search (top 20)
    q_emb = res["model"].encode(
        [BGE_QUERY_PREFIX + norm_query],
        normalize_embeddings=True,
    )[0].tolist()
    vec_res = res["collection"].query(
        query_embeddings=[q_emb],
        n_results=VECTOR_TOP_K,
        include=["distances"],
    )
    vec_ids = vec_res["ids"][0]
    vec_dists = vec_res["distances"][0]
    vec_rank = {cid: r for r, cid in enumerate(vec_ids, start=1)}
    vec_sim = {cid: 1.0 - dist for cid, dist in zip(vec_ids, vec_dists)}

    # 2. BM25 search (top 20)
    bm25_tokens = tokenize_bm25(query)
    bm25_scores = res["bm25"].get_scores(bm25_tokens) if bm25_tokens else []
    bm25_ranked = []
    if len(bm25_scores):
        scored_idxs = sorted(
            range(len(bm25_scores)), key=lambda i: bm25_scores[i], reverse=True
        )
        bm25_ranked = [
            (res["chunk_ids"][i], float(bm25_scores[i]))
            for i in scored_idxs[:BM25_TOP_K]
            if bm25_scores[i] > 0
        ]
    bm25_rank = {cid: r for r, (cid, _) in enumerate(bm25_ranked, start=1)}

    # 3. Reciprocal Rank Fusion over chunks
    rrf: dict[str, float] = {}
    for cid, r in vec_rank.items():
        rrf[cid] = rrf.get(cid, 0.0) + 1.0 / (RRF_K + r)
    for cid, r in bm25_rank.items():
        rrf[cid] = rrf.get(cid, 0.0) + 1.0 / (RRF_K + r)

    fused_ids = sorted(rrf, key=lambda cid: rrf[cid], reverse=True)

    # 4. Aggregate by verse (keep front_matter hits separate)
    chunk_by_id = res["chunk_by_id"]
    verse_buckets: dict[tuple[int, int, int], dict] = {}
    front_matter_hits: list[dict] = []

    for cid in fused_ids:
        chunk = chunk_by_id[cid]
        meta = chunk["metadata"]
        ctype = meta["chunk_type"]
        if ctype == "front_matter":
            if len(front_matter_hits) < 3:
                front_matter_hits.append({
                    "title": meta["title"],
                    "pdf_page_start": meta["pdf_page_start"],
                    "pdf_page_end": meta["pdf_page_end"],
                    "rrf_score": round(rrf[cid], 5),
                    "text": chunk["text"],
                })
            continue

        key = (meta["chapter"], meta["verse_start"], meta["verse_end"])
        bucket = verse_buckets.setdefault(
            key,
            {
                "rrf_score": 0.0,
                "best_vec_sim": None,
                "vec_ranks": [],
                "bm25_ranks": [],
                "purport_chunks": [],
            },
        )
        bucket["rrf_score"] += rrf[cid]
        if cid in vec_rank:
            bucket["vec_ranks"].append(vec_rank[cid])
            sim = vec_sim[cid]
            if bucket["best_vec_sim"] is None or sim > bucket["best_vec_sim"]:
                bucket["best_vec_sim"] = sim
        if cid in bm25_rank:
            bucket["bm25_ranks"].append(bm25_rank[cid])
        if ctype == "purport" and len(bucket["purport_chunks"]) < MAX_PURPORT_CHUNKS:
            bucket["purport_chunks"].append(chunk["text"])

    ranked_keys = sorted(
        verse_buckets, key=lambda k: verse_buckets[k]["rrf_score"], reverse=True
    )[:top_verses]

    verses_out: list[dict] = []
    for key in ranked_keys:
        ch, vs, ve = key
        rec = res["verse_by_key"][key]
        b = verse_buckets[key]
        signals = []
        if b["vec_ranks"]:
            signals.append(f"vec@{min(b['vec_ranks'])}")
        if b["bm25_ranks"]:
            signals.append(f"bm25@{min(b['bm25_ranks'])}")
        verses_out.append({
            "label": verse_label(ch, vs, ve),
            "chapter": ch,
            "verse_start": vs,
            "verse_end": ve,
            "pdf_page_start": rec["pdf_page_start"],
            "pdf_page_end": rec["pdf_page_end"],
            "translation": rec["translation"],
            "purport_chunks": b["purport_chunks"],
            "rrf_score": round(b["rrf_score"], 5),
            "best_vec_sim": round(b["best_vec_sim"], 4) if b["best_vec_sim"] is not None else None,
            "signals": signals,
        })

    return {
        "mode": "hybrid",
        "query_normalized": norm_query,
        "verses": verses_out,
        "front_matter": front_matter_hits,
    }


def format_result(result: dict, max_purport_preview: int = 240) -> str:
    lines = []
    if result["mode"] == "direct":
        lines.append(f"Mode: direct lookup ({result['query_ref']})")
    else:
        lines.append(f"Mode: hybrid (normalized={result['query_normalized']!r})")
    for i, v in enumerate(result["verses"], start=1):
        sig = ", ".join(v["signals"])
        score_s = f" | rrf={v['rrf_score']}" if v["rrf_score"] is not None else ""
        sim_s = f" | sim={v['best_vec_sim']}" if v.get("best_vec_sim") is not None else ""
        lines.append(
            f"\n{i}. BG {v['label']} (p.{v['pdf_page_start']}-{v['pdf_page_end']})"
            f" [{sig}]{score_s}{sim_s}"
        )
        lines.append(f"   TRANSLATION: {v['translation']}")
        if v["purport_chunks"]:
            for pi, pc in enumerate(v["purport_chunks"], start=1):
                preview = pc if len(pc) <= max_purport_preview else pc[:max_purport_preview] + "..."
                lines.append(f"   PURPORT[{pi}]: {preview}")
        else:
            lines.append("   PURPORT: (no matching purport chunk)")
    if result.get("front_matter"):
        fm_s = ", ".join(
            f"{fm['title']} (p.{fm['pdf_page_start']}-{fm['pdf_page_end']}, rrf={fm['rrf_score']})"
            for fm in result["front_matter"]
        )
        lines.append(f"\n[Front matter also in top 20: {fm_s}]")
    return "\n".join(lines)


def main() -> int:
    parser = argparse.ArgumentParser(description="Search Bhagavad-gita As It Is")
    parser.add_argument("query", type=str, help="Question or verse reference (e.g. 'BG 2.47')")
    parser.add_argument("--top", type=int, default=FINAL_VERSES, help="Number of verses to return")
    args = parser.parse_args()
    print(format_result(search(args.query, top_verses=args.top)))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
