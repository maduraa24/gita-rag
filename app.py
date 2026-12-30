"""Streamlit RAG chatbot over Bhagavad-gita As It Is (saffron & cream theme)."""

import json
from pathlib import Path

import pymupdf
import streamlit as st

import answer as rag
import search as retriever

PAGE_MAP_PATH = Path("data/page_map.json")

EXAMPLE_QUESTIONS = [
    "Do I have a right to the fruits of my work?",
    "What does the Gita say about the soul changing bodies?",
    "When does the Lord descend to this world?",
    "What can I offer to Krishna with love and devotion?",
]

st.set_page_config(
    page_title="Bhagavad-gita As It Is — Q&A",
    page_icon="📖",
    layout="wide",
)

# Subtle saffron & cream refinements for high readability
st.markdown(
    """
    <style>
      .gita-header {
        background: linear-gradient(135deg, #F6E6CB 0%, #FBF5EA 100%);
        border-left: 6px solid #C45C18;
        border-radius: 10px;
        padding: 1rem 1.25rem;
        margin-bottom: 0.75rem;
      }
      .gita-header h1 {
        font-family: Georgia, "Times New Roman", serif;
        color: #7A2E06;
        margin: 0 0 0.25rem 0;
        font-size: 1.9rem;
      }
      .gita-header p {
        color: #4A3423;
        margin: 0;
        font-size: 0.96rem;
      }
      .verify-note {
        background-color: #FFF4E0;
        border: 1px solid #E6BE8A;
        border-radius: 8px;
        padding: 0.55rem 0.9rem;
        color: #5C3415;
        font-size: 0.88rem;
        margin-bottom: 0.9rem;
      }
      .source-card {
        background-color: #FFFDF8;
        border: 1px solid #E7D5B8;
        border-left: 4px solid #D47A2A;
        border-radius: 8px;
        padding: 0.7rem 0.95rem;
        margin-bottom: 0.5rem;
      }
      .source-meta {
        font-weight: 700;
        color: #8A3508;
        font-size: 0.95rem;
        margin-bottom: 0.35rem;
      }
      .source-trans {
        font-family: Georgia, "Times New Roman", serif;
        color: #2B1E14;
        margin-bottom: 0.35rem;
      }
      .source-purp {
        color: #4E3B2B;
        font-size: 0.9rem;
      }
      div.stButton > button {
        border-color: #D49B63;
        color: #5C2808;
      }
      div.stButton > button:hover {
        border-color: #C45C18;
        background-color: #F6E2C4;
        color: #4A1C03;
      }
    </style>
    """,
    unsafe_allow_html=True,
)


@st.cache_resource(show_spinner="Loading Gita search index and reranker models...")
def load_backend():
    """Load embedding model, reranker, ChromaDB, BM25, verses.jsonl, and page_map.json once."""
    resources = retriever._load_resources()
    page_map = json.loads(PAGE_MAP_PATH.read_text(encoding="utf-8"))
    return resources, page_map


@st.cache_data(show_spinner=False, max_entries=64)
def render_scanned_page(pdf_path: str, pdf_page: int, dpi: int = 150) -> bytes:
    """Render a single scanned PDF page to PNG bytes."""
    with pymupdf.open(pdf_path) as doc:
        page = doc[pdf_page - 1]
        pix = page.get_pixmap(dpi=dpi)
        return pix.tobytes("png")


def _clear_chat() -> None:
    st.session_state.messages = []
    st.session_state.open_scan = None
    st.session_state.pending_prompt = None


def _render_sources(msg_idx: int, sources: list[dict], page_map: dict) -> None:
    if not sources:
        return
    active = st.session_state.get("open_scan")
    is_expanded = bool(active and active["msg_idx"] == msg_idx)
    with st.expander(f"Sources ({len(sources)} retrieved passages)", expanded=is_expanded):
        for src_idx, src in enumerate(sources):
            ps, pe = src["pdf_page_start"], src["pdf_page_end"]
            page_label = f"PDF p. {ps}" if ps == pe else f"PDF pp. {ps}–{pe}"
            verse_text = (
                f"Ch. {src['chapter']}, v. {src['verse_start']}"
                if src["verse_start"] == src["verse_end"]
                else f"Ch. {src['chapter']}, vv. {src['verse_start']}–{src['verse_end']}"
            )
            purp_html = (
                f'<div class="source-purp"><strong>Purport excerpt:</strong> {src["purport_excerpt"]}</div>'
                if src.get("purport_excerpt")
                else '<div class="source-purp"><em>No purport in the book for this verse.</em></div>'
            )
            st.markdown(
                f"""
                <div class="source-card">
                  <div class="source-meta">{src['label']} ({verse_text}) &nbsp;·&nbsp; {page_label}</div>
                  <div class="source-trans"><strong>Translation:</strong> {src['translation']}</div>
                  {purp_html}
                </div>
                """,
                unsafe_allow_html=True,
            )
            btn_key = f"scan_btn_{msg_idx}_{src_idx}"
            if st.button(f"View scanned page (p. {ps})", key=btn_key):
                st.session_state.open_scan = {
                    "msg_idx": msg_idx,
                    "src_idx": src_idx,
                    "page": ps,
                    "label": src["label"],
                }
                st.rerun()

            active = st.session_state.get("open_scan")
            if active and active["msg_idx"] == msg_idx and active["src_idx"] == src_idx:
                cont_page = active["page"]
                entry = page_map.get(str(cont_page))
                if entry:
                    nav1, nav2, nav3, nav4 = st.columns([1, 1, 2, 1])
                    with nav1:
                        if st.button("← Prev", key=f"prev_{msg_idx}_{src_idx}") and cont_page > 1:
                            active["page"] = cont_page - 1
                            st.rerun()
                    with nav2:
                        if st.button("Next →", key=f"next_{msg_idx}_{src_idx}") and str(cont_page + 1) in page_map:
                            active["page"] = cont_page + 1
                            st.rerun()
                    with nav3:
                        st.caption(
                            f"{active['label']} — Continuous page {cont_page} "
                            f"({entry['pdf']}, p. {entry['pdf_page']})"
                        )
                    with nav4:
                        if st.button("Close", key=f"close_{msg_idx}_{src_idx}"):
                            st.session_state.open_scan = None
                            st.rerun()
                    png_bytes = render_scanned_page(entry["pdf"], entry["pdf_page"])
                    st.image(png_bytes, use_container_width=True)
                else:
                    st.warning(f"Page {cont_page} was not found in data/page_map.json.")


def main() -> None:
    if "messages" not in st.session_state:
        st.session_state.messages = []
    if "open_scan" not in st.session_state:
        st.session_state.open_scan = None
    if "pending_prompt" not in st.session_state:
        st.session_state.pending_prompt = None

    _, page_map = load_backend()

    # Header
    st.markdown(
        """
        <div class="gita-header">
          <h1>Bhagavad-gita As It Is</h1>
          <p>Grounded Q&amp;A over the scanned 1972 edition by A.C. Bhaktivedanta Swami Prabhupada — answers cite retrieved verses and link directly to the scanned pages.</p>
        </div>
        <div class="verify-note">
          <strong>Note:</strong> Text was extracted by OCR from a scanned book and answers are generated from retrieved excerpts. Please verify important points, quotations, and Sanskrit spellings using the <em>View scanned page</em> button or the printed book.
        </div>
        """,
        unsafe_allow_html=True,
    )

    # Sidebar controls
    with st.sidebar:
        st.subheader("Controls")
        if st.button("Clear chat", use_container_width=True, on_click=_clear_chat):
            pass
        st.divider()
        st.markdown("**Example questions**")
        for i, q in enumerate(EXAMPLE_QUESTIONS):
            if st.button(q, key=f"sb_ex_{i}", use_container_width=True):
                st.session_state.pending_prompt = q
        st.divider()
        st.caption(
            "Tip: You can ask natural questions or look up a verse directly "
            "(e.g., `BG 2.47`, `chapter 2 verse 47`, or `1.17`)."
        )

    # Show 4 example question buttons prominently when chat is empty
    if not st.session_state.messages:
        st.markdown("#### Try an example question")
        c1, c2 = st.columns(2)
        for i, q in enumerate(EXAMPLE_QUESTIONS):
            with (c1 if i % 2 == 0 else c2):
                if st.button(q, key=f"main_ex_{i}", use_container_width=True):
                    st.session_state.pending_prompt = q

    # Render chat history
    for idx, msg in enumerate(st.session_state.messages):
        with st.chat_message(msg["role"]):
            if msg.get("is_busy"):
                st.warning(msg["content"])
            elif msg.get("error"):
                st.error(msg["content"])
            else:
                st.markdown(msg["content"])
            if msg["role"] == "assistant" and msg.get("sources"):
                _render_sources(idx, msg["sources"], page_map)

    # Handle input (either typed or clicked example)
    typed_prompt = st.chat_input("Ask a question or enter a verse (e.g. BG 2.47)...")
    prompt = typed_prompt or st.session_state.pending_prompt
    if st.session_state.pending_prompt:
        st.session_state.pending_prompt = None

    if prompt:
        history_for_rag = [
            {"role": m["role"], "content": m["content"]}
            for m in st.session_state.messages
            if not m.get("error")
        ]
        st.session_state.messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)

        with st.chat_message("assistant"):
            with st.spinner("Searching Bhagavad-gita As It Is and preparing your answer..."):
                out = rag.answer_question(prompt, history=history_for_rag)

            if out.get("is_busy"):
                st.warning(
                    "Gemini is currently busy or rate-limited. Please wait a moment and try again."
                )
            elif out.get("error"):
                st.error(out["answer"])
            else:
                st.markdown(out["answer"])

            msg_idx = len(st.session_state.messages)
            st.session_state.messages.append({
                "role": "assistant",
                "content": out["answer"],
                "sources": out.get("sources", []),
                "rewritten_query": out.get("rewritten_query"),
                "retrieval_mode": out.get("retrieval_mode"),
                "error": out.get("error"),
                "is_busy": out.get("is_busy", False),
            })
            if out.get("sources"):
                _render_sources(msg_idx, out["sources"], page_map)


if __name__ == "__main__":
    main()
