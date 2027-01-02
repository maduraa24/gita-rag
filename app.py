"""Streamlit RAG chatbot over Bhagavad-gita As It Is."""

import base64
from datetime import datetime
import hashlib
import json
from pathlib import Path
from zoneinfo import ZoneInfo

import pymupdf
import streamlit as st
import streamlit.components.v1 as components

import answer as rag
import search as retriever

PAGE_MAP_PATH = Path("data/page_map.json")
VERSES_PATH = Path("data/verses.jsonl")
ASSETS_DIR = Path("assets")
INTRO_COMPONENT_DIR = Path(__file__).resolve().parent / "intro_component"
KOLKATA_TZ = ZoneInfo("Asia/Kolkata")

_INTRO_COMPONENT = components.declare_component("gita_intro", path=str(INTRO_COMPONENT_DIR))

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


def _resolve_asset(stem: str, exts: tuple[str, ...]) -> Path:
    for ext in exts:
        candidate = ASSETS_DIR / f"{stem}{ext}"
        if candidate.exists():
            return candidate
    raise FileNotFoundError(f"Missing asset for {stem} ({', '.join(exts)}) in {ASSETS_DIR}")


@st.cache_data(show_spinner=False)
def load_intro_media() -> dict[str, str]:
    """Load intro images and audio as base64 data URIs."""
    vishwarupa_path = _resolve_asset("vishwarupa", (".jpeg", ".jpg"))
    radha_krishna_path = _resolve_asset("radha_krishna", (".jpeg", ".jpg"))
    audio_path = _resolve_asset("intro", (".mpeg", ".mp3"))
    return {
        "vishwarupa": "data:image/jpeg;base64," + base64.b64encode(vishwarupa_path.read_bytes()).decode("ascii"),
        "radha_krishna": "data:image/jpeg;base64," + base64.b64encode(radha_krishna_path.read_bytes()).decode("ascii"),
        "audio": "data:audio/mpeg;base64," + base64.b64encode(audio_path.read_bytes()).decode("ascii"),
    }


@st.cache_resource(show_spinner="Loading Gita search index and reranker models...")
def load_backend():
    """Load embedding model, reranker, ChromaDB, BM25, verses.jsonl, and page_map.json once."""
    resources = retriever._load_resources()
    page_map = json.loads(PAGE_MAP_PATH.read_text(encoding="utf-8"))
    return resources, page_map


@st.cache_data(show_spinner=False)
def load_daily_verses() -> list[dict]:
    """Load all verse entries from data/verses.jsonl for Shloka of the Day."""
    verses = []
    with VERSES_PATH.open("r", encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line:
                continue
            rec = json.loads(line)
            if rec.get("type") == "verse" and rec.get("translation"):
                verses.append(rec)
    return verses


def get_shloka_of_the_day() -> dict | None:
    """Pick one verse deterministically by the current date in Asia/Kolkata."""
    verses = load_daily_verses()
    if not verses:
        return None
    today_ist = datetime.now(KOLKATA_TZ).date().isoformat()
    digest = hashlib.sha256(today_ist.encode("utf-8")).hexdigest()
    idx = int(digest, 16) % len(verses)
    return verses[idx]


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
    st.session_state.anim_run_id = 0


def _render_intro_experience() -> None:
    """Render full-screen two-way intro component (Screen 1 Vishwarupa + audio, Screen 2 curtains + Radha Krishna)."""
    media = load_intro_media()

    # Hide Streamlit chrome while intro is active and expand component iframe to full viewport
    st.markdown(
        """
        <style>
          [data-testid="stSidebar"],
          [data-testid="stHeader"],
          [data-testid="stToolbar"] {
            display: none !important;
          }
          [data-testid="stAppViewContainer"],
          .main {
            background: #060914 !important;
            overflow: hidden !important;
          }
          iframe {
            position: fixed !important;
            inset: 0 !important;
            width: 100vw !important;
            height: 100vh !important;
            z-index: 999999 !important;
            border: none !important;
          }
        </style>
        """,
        unsafe_allow_html=True,
    )

    result = _INTRO_COMPONENT(
        vishwarupa=media["vishwarupa"],
        radha_krishna=media["radha_krishna"],
        audio=media["audio"],
        key="gita_intro_component",
        default=None,
    )
    if result == "done":
        st.session_state.intro_done = True
        st.rerun()


def _apply_chat_styles() -> None:
    """Apply #ffffff background, #0b1f4d input border, #153675 headings/typed text, #0a4d53 body/answers."""
    st.markdown(
        """
        <style>
          /* Main app background */
          html, body,
          [data-testid="stAppViewContainer"],
          [data-testid="stAppViewContainer"] > .main,
          [data-testid="stHeader"],
          [data-testid="stBottom"],
          [data-testid="stBottom"] > div {
            background-color: #ffffff !important;
          }

          /* Keep main content above the falling feathers & flowers */
          [data-testid="stMainBlockContainer"],
          [data-testid="stBottom"] {
            position: relative !important;
            z-index: 2 !important;
          }

          /* Sidebar styling */
          [data-testid="stSidebar"] {
            background-color: #f7f9fc !important;
            border-right: 1px solid #d7e1ee;
            z-index: 3 !important;
          }

          /* Headings in #153675 */
          h1, h2, h3, h4, h5, h6,
          .sidebar-title,
          .shloka-heading,
          .source-meta {
            color: #153675 !important;
            font-family: Georgia, "Times New Roman", serif;
          }

          /* Body text & generated answers in #0a4d53 */
          p, li, span, label,
          [data-testid="stMarkdownContainer"] p,
          [data-testid="stMarkdownContainer"] li,
          [data-testid="stCaptionContainer"],
          [data-testid="stChatMessage"] p,
          [data-testid="stChatMessage"] li,
          [data-testid="stChatMessage"] strong,
          .sidebar-desc,
          .shloka-text,
          .source-trans,
          .source-purp {
            color: #0a4d53 !important;
          }

          /* Keep headings inside markdown #153675 */
          [data-testid="stMarkdownContainer"] h1,
          [data-testid="stMarkdownContainer"] h2,
          [data-testid="stMarkdownContainer"] h3,
          [data-testid="stMarkdownContainer"] h4 {
            color: #153675 !important;
          }

          /* Chat message containers */
          [data-testid="stChatMessage"] {
            background-color: rgba(247, 250, 253, 0.92) !important;
            border: 1px solid #dce6f2 !important;
            border-radius: 12px !important;
            padding: 0.85rem 1rem !important;
          }

          /* Question box: thick very dark blue (#0b1f4d) border, white inside, typed text #153675 */
          [data-testid="stChatInput"] > div,
          [data-testid="stChatInput"] [data-baseweb="textarea"],
          [data-testid="stChatInput"] [data-baseweb="base-input"] {
            background-color: #ffffff !important;
            border: 3px solid #0b1f4d !important;
            border-radius: 14px !important;
            box-shadow: 0 2px 10px rgba(11, 31, 77, 0.08) !important;
          }
          [data-testid="stChatInput"] textarea {
            background-color: #ffffff !important;
            color: #153675 !important;
            caret-color: #153675 !important;
            font-weight: 500 !important;
          }
          [data-testid="stChatInput"] textarea::placeholder {
            color: #4f678e !important;
            opacity: 1 !important;
          }
          [data-testid="stChatInput"] button {
            color: #0b1f4d !important;
          }

          /* Readable buttons */
          div.stButton > button {
            background-color: #ffffff !important;
            border: 1.5px solid #153675 !important;
            color: #153675 !important;
            font-weight: 500 !important;
            border-radius: 8px !important;
          }
          div.stButton > button p,
          div.stButton > button span {
            color: #153675 !important;
          }
          div.stButton > button:hover {
            background-color: #eef3fa !important;
            border-color: #0b1f4d !important;
            color: #0b1f4d !important;
          }

          /* Sidebar Shloka of the Day card */
          .shloka-card {
            background-color: #ffffff;
            border: 1px solid #cdd9ea;
            border-left: 4px solid #153675;
            border-radius: 8px;
            padding: 0.75rem 0.9rem;
            margin: 0.4rem 0 0.6rem 0;
          }
          .shloka-heading {
            font-size: 0.85rem;
            font-weight: 700;
            letter-spacing: 0.8px;
            margin-bottom: 0.25rem;
          }
          .shloka-ref {
            font-size: 0.9rem;
            font-weight: 700;
            color: #153675 !important;
            margin-bottom: 0.3rem;
          }
          .shloka-text {
            font-family: Georgia, "Times New Roman", serif;
            font-size: 0.9rem;
            line-height: 1.45;
          }

          /* Source cards */
          .source-card {
            background-color: #ffffff;
            border: 1px solid #d4dfec;
            border-left: 4px solid #153675;
            border-radius: 8px;
            padding: 0.7rem 0.95rem;
            margin-bottom: 0.5rem;
          }
          .source-meta {
            font-weight: 700;
            font-size: 0.95rem;
            margin-bottom: 0.35rem;
          }
          .source-trans {
            font-family: Georgia, "Times New Roman", serif;
            margin-bottom: 0.35rem;
          }
          .source-purp {
            font-size: 0.9rem;
          }

          /* Expander readability */
          [data-testid="stExpander"] summary,
          [data-testid="stExpander"] summary p {
            color: #153675 !important;
            font-weight: 600 !important;
          }

          /* Sidebar links */
          [data-testid="stSidebar"] a {
            color: #153675 !important;
            font-weight: 600;
            text-decoration: underline;
          }
        </style>
        """,
        unsafe_allow_html=True,
    )


def _render_falling_flora(run_id: int) -> None:
    """Render SVG/CSS peacock feathers and pink champak flowers falling behind content and settling."""
    if run_id <= 0:
        return

    feather_svg = (
        '<svg viewBox="0 0 60 110" width="38" height="70" xmlns="http://www.w3.org/2000/svg">'
        '<path d="M30 105 Q31 55 30 10" stroke="#1b7a6e" stroke-width="2.2" fill="none" stroke-linecap="round"/>'
        '<ellipse cx="30" cy="34" rx="18" ry="28" fill="#1e8f7b" opacity="0.72"/>'
        '<ellipse cx="30" cy="32" rx="12" ry="19" fill="#0d4f8b" opacity="0.85"/>'
        '<ellipse cx="30" cy="31" rx="7" ry="11" fill="#d9a441" opacity="0.9"/>'
        '<ellipse cx="30" cy="31" rx="4" ry="6.5" fill="#0b1f4d"/>'
        '<path d="M30 62 L14 72 M30 70 L16 80 M30 78 L18 88 M30 62 L46 72 M30 70 L44 80 M30 78 L42 88" '
        'stroke="#239b82" stroke-width="1.4" stroke-linecap="round" opacity="0.75"/>'
        '</svg>'
    )
    flower_svg = (
        '<svg viewBox="0 0 60 60" width="30" height="30" xmlns="http://www.w3.org/2000/svg">'
        '<g transform="translate(30,30)">'
        '<ellipse rx="6.5" ry="16" transform="rotate(0) translate(0,-12)" fill="#f497b6" opacity="0.88"/>'
        '<ellipse rx="6.5" ry="16" transform="rotate(72) translate(0,-12)" fill="#f7aec7" opacity="0.88"/>'
        '<ellipse rx="6.5" ry="16" transform="rotate(144) translate(0,-12)" fill="#f497b6" opacity="0.88"/>'
        '<ellipse rx="6.5" ry="16" transform="rotate(216) translate(0,-12)" fill="#f7aec7" opacity="0.88"/>'
        '<ellipse rx="6.5" ry="16" transform="rotate(288) translate(0,-12)" fill="#f497b6" opacity="0.88"/>'
        '<circle r="5.5" fill="#f4c553"/>'
        '</g></svg>'
    )

    # 12 items spread across the width with varied delays, durations, and resting spots near bottom
    specs = [
        (4, 0.0, 4.2, -14, 90, True),
        (11, 0.35, 3.8, 18, 92, False),
        (19, 0.15, 4.5, -22, 89, True),
        (27, 0.55, 4.0, 12, 93, False),
        (36, 0.25, 4.4, 24, 91, True),
        (45, 0.65, 3.9, -16, 92, False),
        (54, 0.10, 4.6, 15, 90, True),
        (63, 0.45, 4.1, -20, 93, False),
        (72, 0.30, 4.3, 22, 89, True),
        (81, 0.50, 3.7, -12, 92, False),
        (89, 0.20, 4.5, 16, 91, True),
        (94, 0.60, 4.0, -18, 93, False),
    ]

    keyframes_css = []
    items_html = []
    for idx, (left_pct, delay, dur, rot, end_vh, is_feather) in enumerate(specs):
        anim_name = f"floraSettle_{run_id}_{idx}"
        keyframes_css.append(
            f"""
            @keyframes {anim_name} {{
              0% {{
                transform: translate3d(0, -12vh, 0) rotate(0deg);
                opacity: 0;
              }}
              12% {{
                opacity: 0.62;
              }}
              75% {{
                transform: translate3d({14 if idx % 2 == 0 else -14}px, {end_vh * 0.78:.1f}vh, 0) rotate({rot * 0.7:.1f}deg);
                opacity: 0.58;
              }}
              100% {{
                transform: translate3d({-8 if idx % 2 == 0 else 8}px, {end_vh}vh, 0) rotate({rot}deg);
                opacity: 0.52;
              }}
            }}
            """
        )
        svg = feather_svg if is_feather else flower_svg
        items_html.append(
            f'<div class="flora-item" style="left:{left_pct}%; '
            f'animation: {anim_name} {dur}s cubic-bezier(0.25, 0.8, 0.35, 1) {delay}s forwards;">'
            f"{svg}</div>"
        )

    st.markdown(
        f"""
        <style>
          .flora-layer {{
            position: fixed;
            inset: 0;
            width: 100vw;
            height: 100vh;
            z-index: 0;
            pointer-events: none !important;
            overflow: hidden;
          }}
          .flora-item {{
            position: absolute;
            top: 0;
            opacity: 0;
            pointer-events: none !important;
            will-change: transform, opacity;
          }}
          {"".join(keyframes_css)}
        </style>
        <div class="flora-layer" data-run="{run_id}" aria-hidden="true">
          {"".join(items_html)}
        </div>
        """,
        unsafe_allow_html=True,
    )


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


def _render_sidebar() -> None:
    with st.sidebar:
        st.markdown('<h2 class="sidebar-title">Bhagavad-Gita As It Is</h2>', unsafe_allow_html=True)
        st.markdown(
            '<p class="sidebar-desc">'
            "Answers are based on Bhagavad-Gita As It Is by His Divine Grace A.C. Bhaktivedanta "
            "Swami Prabhupada. Each answer cites the verses used and links to their pages in the "
            "scanned 1972 edition."
            "</p>",
            unsafe_allow_html=True,
        )

        shloka = get_shloka_of_the_day()
        if shloka:
            ch = shloka["chapter"]
            vs, ve = shloka["verse_start"], shloka["verse_end"]
            ref_str = f"Chapter {ch}, Verse {vs}" if vs == ve else f"Chapter {ch}, Verses {vs}–{ve}"
            st.markdown(
                f"""
                <div class="shloka-card">
                  <div class="shloka-heading">SHLOKA OF THE DAY</div>
                  <div class="shloka-ref">{ref_str}</div>
                  <div class="shloka-text">{shloka['translation']}</div>
                </div>
                """,
                unsafe_allow_html=True,
            )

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
        st.markdown(
            '<p class="sidebar-desc" style="font-size: 0.86rem; margin-top: 0.4rem;">'
            "Made with devotion by Maduraa and Jashwanth<br/>"
            '<a href="https://github.com/maduraa24/gita-rag" target="_blank" rel="noopener noreferrer">'
            "https://github.com/maduraa24/gita-rag</a>"
            "</p>",
            unsafe_allow_html=True,
        )

        st.divider()
        st.button("Clear chat", use_container_width=True, on_click=_clear_chat)


def main() -> None:
    if "messages" not in st.session_state:
        st.session_state.messages = []
    if "open_scan" not in st.session_state:
        st.session_state.open_scan = None
    if "pending_prompt" not in st.session_state:
        st.session_state.pending_prompt = None
    if "intro_done" not in st.session_state:
        st.session_state.intro_done = False
    if "anim_run_id" not in st.session_state:
        st.session_state.anim_run_id = 0

    if not st.session_state.intro_done:
        _render_intro_experience()
        return

    _, page_map = load_backend()
    _apply_chat_styles()
    _render_sidebar()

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
        # Increment animation run ID immediately on submission so feathers & flowers restart now
        st.session_state.anim_run_id += 1
        _render_falling_flora(st.session_state.anim_run_id)

        history_for_rag = [
            {"role": m["role"], "content": m["content"]}
            for m in st.session_state.messages
            if not m.get("error")
        ]
        st.session_state.messages.append({"role": "user", "content": prompt})
        with st.chat_message("user"):
            st.markdown(prompt)

        with st.chat_message("assistant"):
            with st.spinner("Searching Bhagavad-Gita As It Is and preparing your answer..."):
                try:
                    out = rag.answer_question(prompt, history=history_for_rag)
                except Exception:
                    out = {
                        "answer": rag.FRIENDLY_ERROR,
                        "sources": [],
                        "error": True,
                    }

            if out.get("error"):
                st.warning(rag.FRIENDLY_ERROR)
            else:
                st.markdown(out["answer"])

            msg_idx = len(st.session_state.messages)
            st.session_state.messages.append({
                "role": "assistant",
                "content": rag.FRIENDLY_ERROR if out.get("error") else out["answer"],
                "sources": [] if out.get("error") else out.get("sources", []),
                "rewritten_query": out.get("rewritten_query"),
                "retrieval_mode": out.get("retrieval_mode"),
                "error": bool(out.get("error")),
            })
            if out.get("sources"):
                _render_sources(msg_idx, out["sources"], page_map)
    elif st.session_state.anim_run_id > 0:
        # Keep settled feathers & flowers visible across reruns (e.g. viewing scanned pages)
        _render_falling_flora(st.session_state.anim_run_id)


if __name__ == "__main__":
    main()
