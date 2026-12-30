"""Hybrid retriever (direct lookup + BGE vector + stemmed BM25 + best-chunk RRF + reranker)."""

import argparse
import json
from pathlib import Path
import pickle
import re

import chromadb
from sentence_transformers import CrossEncoder, SentenceTransformer

from index import (
    BM25_PATH,
    CHROMA_DIR,
    COLLECTION_NAME,
    MODEL_NAME,
    VERSES_PATH,
    normalize_text,
    tokenize_bm25,
)

BGE_QUERY_PREFIX = "Represent this sentence for searching relevant passages: "
RERANKER_MODEL = "cross-encoder/ms-marco-MiniLM-L-6-v2"
VECTOR_TOP_K = 40
BM25_TOP_K = 40
RRF_K = 60
MAX_CANDIDATE_VERSES = 30
FINAL_VERSES = 6
MAX_PURPORT_CHUNKS = 2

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
    reranker = CrossEncoder(RERANKER_MODEL)

    chunk_by_id = {
        cid: {"id": cid, "text": txt, "metadata": meta}
        for cid, txt, meta in zip(
            bm25_data["chunk_ids"], bm25_data["texts"], bm25_data["metadatas"]
        )
    }
    first_purport_by_key: dict[tuple[int, int, int], str] = {}
    trans_by_key: dict[tuple[int, int, int], str] = {}
    for cid in sorted(chunk_by_id):
        meta = chunk_by_id[cid]["metadata"]
        ctype = meta["chunk_type"]
        if ctype == "front_matter":
            continue
        key = (meta["chapter"], meta["verse_start"], meta["verse_end"])
        if ctype == "translation":
            trans_by_key[key] = chunk_by_id[cid]["text"]
        elif ctype == "purport" and key not in first_purport_by_key:
            first_purport_by_key[key] = chunk_by_id[cid]["text"]

    _CACHE.update({
        "verse_by_key": verse_by_key,
        "bm25": bm25_data["bm25"],
        "chunk_ids": bm25_data["chunk_ids"],
        "chunk_by_id": chunk_by_id,
        "trans_by_key": trans_by_key,
        "first_purport_by_key": first_purport_by_key,
        "collection": collection,
        "model": model,
        "reranker": reranker,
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
                "rerank_score": None,
                "signals": ["direct"],
            })
    return {"mode": "direct", "query_ref": f"{ch}.{v}", "verses": matches, "front_matter": []}


def search(query: str, top_verses: int = FINAL_VERSES, force_hybrid: bool = False) -> dict:
    """Direct verse lookup (unless force_hybrid), or top-40 vec + BM25 -> RRF -> rerank."""
    res = _load_resources()
    if not force_hybrid:
        ref = parse_verse_ref(query)
        if ref is not None:
            return _direct_lookup(ref[0], ref[1], res)

    norm_query = normalize_text(query)

    # 1. Vector search (top 40)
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

    # 2. Stemmed BM25 search (top 40)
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

    # 3. Best-chunk-per-list RRF score per verse (not sum across chunks)
    chunk_by_id = res["chunk_by_id"]
    verse_buckets: dict[tuple[int, int, int], dict] = {}
    front_matter_map: dict[str, dict] = {}

    all_cids = set(vec_rank) | set(bm25_rank)
    for cid in all_cids:
        chunk = chunk_by_id[cid]
        meta = chunk["metadata"]
        vr = vec_rank.get(cid)
        br = bm25_rank.get(cid)
        c_rrf = (1.0 / (RRF_K + vr) if vr is not None else 0.0) + (
            1.0 / (RRF_K + br) if br is not None else 0.0
        )
        if meta["chunk_type"] == "front_matter":
            front_matter_map[cid] = {
                "title": meta["title"],
                "pdf_page_start": meta["pdf_page_start"],
                "pdf_page_end": meta["pdf_page_end"],
                "rrf_score": round(c_rrf, 5),
                "text": chunk["text"],
            }
            continue

        key = (meta["chapter"], meta["verse_start"], meta["verse_end"])
        bucket = verse_buckets.setdefault(
            key,
            {
                "best_vec_rank": None,
                "best_bm25_rank": None,
                "best_vec_sim": None,
                "purport_candidates": [],  # (chunk_rrf, text)
            },
        )
        if vr is not None:
            if bucket["best_vec_rank"] is None or vr < bucket["best_vec_rank"]:
                bucket["best_vec_rank"] = vr
            sim = vec_sim[cid]
            if bucket["best_vec_sim"] is None or sim > bucket["best_vec_sim"]:
                bucket["best_vec_sim"] = sim
        if br is not None:
            if bucket["best_bm25_rank"] is None or br < bucket["best_bm25_rank"]:
                bucket["best_bm25_rank"] = br
        if meta["chunk_type"] == "purport":
            bucket["purport_candidates"].append((c_rrf, chunk["text"]))

    for b in verse_buckets.values():
        b["rrf_score"] = (
            (1.0 / (RRF_K + b["best_vec_rank"]) if b["best_vec_rank"] is not None else 0.0)
            + (1.0 / (RRF_K + b["best_bm25_rank"]) if b["best_bm25_rank"] is not None else 0.0)
        )
        b["purport_candidates"].sort(key=lambda x: x[0], reverse=True)

    cand_limit = max(MAX_CANDIDATE_VERSES, top_verses)
    candidate_keys = sorted(
        verse_buckets, key=lambda k: verse_buckets[k]["rrf_score"], reverse=True
    )[:cand_limit]

    # 4. Rerank candidate verses with BAAI/bge-reranker-base (translation + best purport chunk)
    pairs = []
    for key in candidate_keys:
        b = verse_buckets[key]
        trans = res["trans_by_key"].get(key, res["verse_by_key"][key]["translation"])
        if b["purport_candidates"]:
            best_purp = b["purport_candidates"][0][1]
        else:
            best_purp = res["first_purport_by_key"].get(key, "")
        passage = f"Translation: {trans}\nPurport: {best_purp}" if best_purp else f"Translation: {trans}"
        pairs.append((query, passage))

    rerank_scores = res["reranker"].predict(pairs) if pairs else []
    scored_candidates = sorted(
        zip(candidate_keys, rerank_scores),
        key=lambda x: float(x[1]),
        reverse=True,
    )[:top_verses]

    verses_out: list[dict] = []
    for key, rscore in scored_candidates:
        ch, vs, ve = key
        rec = res["verse_by_key"][key]
        b = verse_buckets[key]
        signals = []
        if b["best_vec_rank"] is not None:
            signals.append(f"vec@{b['best_vec_rank']}")
        if b["best_bm25_rank"] is not None:
            signals.append(f"bm25@{b['best_bm25_rank']}")
        purport_chunks = [t for _, t in b["purport_candidates"][:MAX_PURPORT_CHUNKS]]
        if not purport_chunks and key in res["first_purport_by_key"]:
            purport_chunks = [res["first_purport_by_key"][key]]
        verses_out.append({
            "label": verse_label(ch, vs, ve),
            "chapter": ch,
            "verse_start": vs,
            "verse_end": ve,
            "pdf_page_start": rec["pdf_page_start"],
            "pdf_page_end": rec["pdf_page_end"],
            "translation": rec["translation"],
            "purport_chunks": purport_chunks,
            "rrf_score": round(b["rrf_score"], 5),
            "rerank_score": round(float(rscore), 4),
            "best_vec_sim": round(b["best_vec_sim"], 4) if b["best_vec_sim"] is not None else None,
            "signals": signals,
        })

    front_matter_hits = sorted(
        front_matter_map.values(), key=lambda x: x["rrf_score"], reverse=True
    )[:3]

    return {
        "mode": "hybrid",
        "query_normalized": norm_query,
        "candidate_count": len(candidate_keys),
        "verses": verses_out,
        "front_matter": front_matter_hits,
    }


def format_result(result: dict, max_purport_preview: int = 240) -> str:
    lines = []
    if result["mode"] == "direct":
        lines.append(f"Mode: direct lookup ({result['query_ref']})")
    else:
        lines.append(
            f"Mode: hybrid+rerank (normalized={result['query_normalized']!r}, "
            f"candidates={result.get('candidate_count')})"
        )
    for i, v in enumerate(result["verses"], start=1):
        sig = ", ".join(v["signals"])
        rr_s = f" | rerank={v['rerank_score']}" if v.get("rerank_score") is not None else ""
        score_s = f" | rrf={v['rrf_score']}" if v.get("rrf_score") is not None else ""
        sim_s = f" | sim={v['best_vec_sim']}" if v.get("best_vec_sim") is not None else ""
        lines.append(
            f"\n{i}. BG {v['label']} (p.{v['pdf_page_start']}-{v['pdf_page_end']})"
            f" [{sig}]{rr_s}{score_s}{sim_s}"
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
        lines.append(f"\n[Front matter also in top 40: {fm_s}]")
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
