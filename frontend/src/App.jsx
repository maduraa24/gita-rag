import React, { useEffect, useRef, useState } from "react";
import {
  Bookmark,
  Check,
  ChevronDown,
  Copy,
  FileText,
  Info,
  Loader2,
  Menu,
  MessageSquare,
  PanelLeft,
  Send,
  Share2,
  Square,
  ThumbsDown,
  ThumbsUp,
  X
} from "lucide-react";
import AboutModal from "./components/AboutModal.jsx";
import BookmarksPanel, { formatPrintedPageLabel } from "./components/BookmarksPanel.jsx";
import ChatsPanel from "./components/ChatsPanel.jsx";
import FallingFlora from "./components/FallingFlora.jsx";
import IntroOverlay from "./components/IntroOverlay.jsx";
import ScannedPageModal from "./components/ScannedPageModal.jsx";
import ShareCardModal from "./components/ShareCardModal.jsx";
import Sidebar from "./components/Sidebar.jsx";
import VerseReaderModal from "./components/VerseReaderModal.jsx";
import { APP_TAGLINE } from "./utils/shareCard.js";
import useAnimatedPresence from "./utils/useAnimatedPresence.js";

const EXAMPLE_QUESTIONS = [
  "Do I have a right to the fruits of my work?",
  "What does the Gita say about the soul changing bodies?",
  "When does the Lord descend to this world?",
  "What can I offer to Krishna with love and devotion?"
];

const SIDEBAR_OPEN_KEY = "gita_sidebar_open";
const FONT_SCALE_KEY = "gita_font_scale";
const BOOKMARKS_KEY = "gita_bookmarks";
const CHATS_KEY = "gita_chats";
const INTRO_SEEN_KEY = "gita_intro_seen_v2";
const FRIENDLY_ERROR =
  "Hare Krishna! I am unable to answer right now. Please try again after some time.";

function replaceBlessedLord(text) {
  if (!text) return text;
  return text
    .replace(/\bThe Blessed Lord said:/gi, "Krishna said:")
    .replace(/\bthe Blessed Lord\b/gi, "Krishna")
    .replace(/\bBlessed Lord\b/gi, "Krishna");
}

function renderInline(line, keyPrefix = "") {
  const tokenRe = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`\n]+`)/g;
  const parts = line.split(tokenRe);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={`${keyPrefix}-${idx}`} className="font-semibold text-[#6b1e1e]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
      return (
        <em key={`${keyPrefix}-${idx}`} className="italic">
          {part.slice(1, -1)}
        </em>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={`${keyPrefix}-${idx}`}
          className="rounded bg-[#f1e3c6]/80 px-1 py-0.5 text-[0.9em] text-[#6b1e1e]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
  });
}

function FormattedText({ text, fontSize }) {
  const cleaned = replaceBlessedLord(text || "");
  const lines = cleaned.split(/\r?\n/);
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const trimmed = lines[i].trim();
    if (!trimmed) {
      i++;
      continue;
    }

    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      blocks.push(
        <h4
          key={`h-${i}`}
          className="font-heading pt-1 text-[1.12em] font-bold tracking-tight text-[#6b1e1e]"
        >
          {renderInline(hMatch[2], `h-${i}`)}
        </h4>
      );
      i++;
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*]\s+/, ""));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="list-disc space-y-1.5 pl-5 marker:text-[#6b1e1e]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-[1.64]">
              {renderInline(item, `ul-${i}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ""));
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="list-decimal space-y-1.5 pl-5 marker:font-semibold marker:text-[#6b1e1e]">
          {items.map((item, idx) => (
            <li key={idx} className="leading-[1.64]">
              {renderInline(item, `ol-${i}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    const paraLines = [];
    while (
      i < lines.length &&
      lines[i].trim() &&
      !/^(#{1,4})\s+/.test(lines[i].trim()) &&
      !/^[-*]\s+/.test(lines[i].trim()) &&
      !/^\d+\.\s+/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i].trim());
      i++;
    }
    blocks.push(
      <p key={`p-${i}`} className="leading-[1.66]">
        {paraLines.map((pl, idx) => (
          <React.Fragment key={idx}>
            {renderInline(pl, `p-${i}-${idx}`)}
            {idx < paraLines.length - 1 && <br />}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return (
    <div
      className="space-y-2.5 font-medium text-[#2a1a0e]"
      style={{ fontSize: `${fontSize}px` }}
    >
      {blocks}
    </div>
  );
}

function MessageActions({ msg, userQuestion, isBookmarked, onToggleBookmark }) {
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState(msg.feedback || null);

  const bmId = `answer:${msg.id}`;
  const saved = isBookmarked(bmId);

  const handleCopy = async () => {
    const refs = (msg.sources || []).map((s) => {
      const pStr = formatPrintedPageLabel(s.printed_page_start, s.printed_page_end);
      return pStr ? `${s.label} (${pStr})` : s.label;
    });
    const fullText = refs.length
      ? `${msg.content}\n\nReferences: ${refs.join(", ")}`
      : msg.content;
    try {
      await navigator.clipboard.writeText(fullText);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = fullText;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    }
  };

  const sendFeedback = async (nextRating) => {
    if (rating === nextRating) return;
    setRating(nextRating);
    try {
      await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rating: nextRating,
          question: userQuestion || "",
          answer: msg.content || "",
          sources: (msg.sources || []).map((s) => s.label)
        })
      });
    } catch {
      // keep silent UI state
    }
  };

  const handleBookmark = () => {
    onToggleBookmark({
      id: bmId,
      kind: "answer",
      title: userQuestion || "Saved answer",
      snippet: (msg.content || "").replace(/[*#`]/g, "").slice(0, 140),
      question: userQuestion || "",
      answer: msg.content || "",
      sources: msg.sources || []
    });
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-[#b8862f]/25 pt-2.5">
      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex items-center gap-1 rounded-full border border-[#b8862f]/40 bg-[#faf0da]/55 px-2.5 py-1 text-[11.5px] font-semibold text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#faf0da]/80"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-[#3e6b2c]" />
            Copied
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5 text-[#b8862f]" />
            Copy
          </>
        )}
      </button>

      <button
        type="button"
        onClick={handleBookmark}
        aria-label={saved ? "Remove answer bookmark" : "Bookmark answer"}
        className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11.5px] font-semibold transition ${
          saved
            ? "border-[#6b1e1e]/60 bg-[#6b1e1e]/15 text-[#6b1e1e]"
            : "border-[#b8862f]/40 bg-[#faf0da]/55 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#faf0da]/80"
        }`}
      >
        <Bookmark className={`h-3.5 w-3.5 ${saved ? "fill-[#6b1e1e]" : "text-[#b8862f]"}`} />
        {saved ? "Saved" : "Save"}
      </button>

      <button
        type="button"
        aria-label="Helpful answer"
        onClick={() => sendFeedback("up")}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11.5px] font-semibold transition ${
          rating === "up"
            ? "border-[#6b1e1e]/60 bg-[#6b1e1e]/15 text-[#6b1e1e]"
            : "border-[#b8862f]/40 bg-[#faf0da]/55 text-[#2a1a0e]/80 hover:border-[#b8862f] hover:bg-[#faf0da]/80"
        }`}
      >
        <ThumbsUp className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        aria-label="Not helpful answer"
        onClick={() => sendFeedback("down")}
        className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11.5px] font-semibold transition ${
          rating === "down"
            ? "border-[#6b1e1e]/60 bg-[#6b1e1e]/15 text-[#6b1e1e]"
            : "border-[#b8862f]/40 bg-[#faf0da]/55 text-[#2a1a0e]/80 hover:border-[#b8862f] hover:bg-[#faf0da]/80"
        }`}
      >
        <ThumbsDown className="h-3.5 w-3.5" />
      </button>
      {rating && (
        <span className="ml-1 text-[11px] font-medium text-[#6b1e1e]/80">
          Thanks for your feedback
        </span>
      )}
    </div>
  );
}

function SourcesAccordion({
  sources,
  onOpenScan,
  onShareVerse,
  isBookmarked,
  onToggleBookmark
}) {
  const [open, setOpen] = useState(false);
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-2.5 pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#6b1e1e] hover:text-[#8d2d2d]"
      >
        <ChevronDown
          className={`h-4 w-4 text-[#b8862f] transition-transform duration-200 ${
            open ? "rotate-180" : "rotate-0"
          }`}
        />
        Sources ({sources.length} retrieved {sources.length === 1 ? "passage" : "passages"})
      </button>

      <div className="accordion-grid" data-open={open ? "true" : "false"} aria-hidden={!open}>
        <div className="accordion-inner">
          <div className="mt-3 space-y-2.5">
          {sources.map((src, idx) => {
            const pdfPageStart = src.pdf_page_start;
            const printedStart = src.printed_page_start;
            const printedEnd = src.printed_page_end;
            const pageLabel = formatPrintedPageLabel(printedStart, printedEnd);
            const scanBtnLabel = printedStart
              ? `View scanned page (p. ${printedStart})`
              : "View scanned page";
            const verseText =
              src.verse_start === src.verse_end
                ? `Ch. ${src.chapter}, v. ${src.verse_start}`
                : `Ch. ${src.chapter}, vv. ${src.verse_start}–${src.verse_end}`;
            const bmId = `verse:${src.chapter}:${src.verse_start}-${src.verse_end}`;
            const saved = isBookmarked(bmId);

            return (
              <div
                key={`${src.label}-${idx}`}
                className="parchment-source rounded-xl p-3.5 text-[#2a1a0e]"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="font-heading text-[15px] font-bold text-[#6b1e1e]">
                    {src.label}{" "}
                    <span className="font-sans text-xs font-medium text-[#2a1a0e]/80">
                      ({verseText}){pageLabel ? ` · ${pageLabel}` : ""}
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label={saved ? `Remove bookmark ${src.label}` : `Bookmark ${src.label}`}
                    onClick={() =>
                      onToggleBookmark({
                        id: bmId,
                        kind: "verse",
                        title: src.label,
                        snippet: src.translation,
                        chapter: src.chapter,
                        verse: src.verse_start,
                        verse_start: src.verse_start,
                        verse_end: src.verse_end,
                        pdf_page_start: src.pdf_page_start,
                        pdf_page_end: src.pdf_page_end,
                        printed_page_start: printedStart,
                        printed_page_end: printedEnd
                      })
                    }
                    className={`shrink-0 rounded-full border p-1.5 transition ${
                      saved
                        ? "border-[#6b1e1e]/55 bg-[#6b1e1e]/12 text-[#6b1e1e]"
                        : "border-[#b8862f]/40 bg-[#faf0da]/60 text-[#b8862f] hover:border-[#b8862f]"
                    }`}
                  >
                    <Bookmark className={`h-3.5 w-3.5 ${saved ? "fill-[#6b1e1e]" : ""}`} />
                  </button>
                </div>
                <p className="mt-1.5 text-[13.5px] font-medium leading-relaxed text-[#2a1a0e]">
                  <strong className="font-semibold text-[#6b1e1e]">Translation: </strong>
                  {replaceBlessedLord(src.translation)}
                </p>
                {src.purport_excerpt ? (
                  <p className="mt-1.5 text-[12.5px] font-medium leading-relaxed text-[#2a1a0e]/92">
                    <strong className="font-semibold text-[#6b1e1e]">Purport excerpt: </strong>
                    {replaceBlessedLord(src.purport_excerpt)}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs italic text-[#2a1a0e]/70">
                    No purport in the book for this verse.
                  </p>
                )}
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenScan({ page: pdfPageStart, label: src.label })}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da]/70 px-3 py-1 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
                  >
                    <FileText className="h-3.5 w-3.5 text-[#b8862f]" />
                    {scanBtnLabel}
                  </button>
                  {onShareVerse && (
                    <button
                      type="button"
                      onClick={() =>
                        onShareVerse({
                          chapter: src.chapter,
                          verse_start: src.verse_start,
                          verse_end: src.verse_end,
                          label: src.label,
                          translation: replaceBlessedLord(src.translation),
                          sanskrit_image: src.sanskrit_image || null,
                          printed_page_start: printedStart,
                          printed_page_end: printedEnd
                        })
                      }
                      className="inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da]/70 px-3 py-1 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
                    >
                      <Share2 className="h-3.5 w-3.5 text-[#b8862f]" />
                      Share
                    </button>
                  )}
                </div>
              </div>
            );
          })}
          </div>
        </div>
      </div>
    </div>
  );
}

function SavedAnswerModal({ bookmark, fontSize, onClose, onOpenScan, onRemove }) {
  const { shouldRender, isClosing, displayValue } = useAnimatedPresence(bookmark, 220);

  useEffect(() => {
    if (!bookmark) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bookmark, onClose]);

  if (!shouldRender || !displayValue) return null;

  return (
    <div
      className={`${
        isClosing ? "modal-backdrop-exit" : "modal-backdrop-enter"
      } fixed inset-0 z-50 flex items-center justify-center bg-[#2b1d12]/55 p-3 backdrop-blur-sm sm:p-6`}
      onClick={onClose}
    >
      <div
        className={`${
          isClosing ? "modal-card-exit" : "modal-card-enter"
        } flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#b8862f]/60 bg-[#faf0da] text-[#2a1a0e] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#b8862f]/35 bg-[#f1e3c6] px-5 py-3.5">
          <div className="min-w-0">
            <div className="text-[10.5px] font-semibold uppercase tracking-widest text-[#8b5e24]">
              Bookmarked Answer
            </div>
            <h3 className="font-heading truncate text-xl font-bold text-[#6b1e1e]">
              {displayValue.question || "Saved answer"}
            </h3>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onRemove(displayValue.id);
                onClose();
              }}
              className="inline-flex items-center gap-1 rounded-full border border-[#6b1e1e]/40 bg-[#faf0da] px-3 py-1 text-xs font-semibold text-[#6b1e1e] transition hover:bg-[#6b1e1e]/10"
            >
              Remove
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close bookmarked answer"
              className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5">
          <FormattedText text={displayValue.answer} fontSize={fontSize} />
          {displayValue.sources && displayValue.sources.length > 0 && (
            <div className="mt-5 border-t border-[#b8862f]/30 pt-4">
              <div className="font-heading mb-2 text-xs font-bold uppercase tracking-wider text-[#6b1e1e]">
                Referenced Verses
              </div>
              <div className="flex flex-wrap gap-2">
                {displayValue.sources.map((s, idx) => {
                  const pStr = formatPrintedPageLabel(s.printed_page_start, s.printed_page_end);
                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        onClose();
                        onOpenScan({ page: s.pdf_page_start, label: s.label });
                      }}
                      className="rounded-full border border-[#b8862f]/50 bg-[#f7ebd2] px-3 py-1 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f]"
                    >
                      {s.label}{pStr ? ` · ${pStr}` : ""}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [showIntro, setShowIntro] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.has("introAt")) return true;
    if (params.get("intro") === "done") return false;
    if (
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return false;
    }
    return sessionStorage.getItem(INTRO_SEEN_KEY) !== "1";
  });
  const [introKey, setIntroKey] = useState(0);
  const [aboutOpen, setAboutOpen] = useState(false);
  const audioRef = useRef(null);
  const introAudioStartedRef = useRef(false);
  const showIntroRef = useRef(showIntro);
  showIntroRef.current = showIntro;

  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_OPEN_KEY);
    return saved === null ? true : saved === "1";
  });
  // Only one right panel opens at a time: null | "bookmarks" | "chats"
  const [activeRightPanel, setActiveRightPanel] = useState(null);
  const [bookmarks, setBookmarks] = useState(() => {
    try {
      const raw = localStorage.getItem(BOOKMARKS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [savedChats, setSavedChats] = useState(() => {
    try {
      const raw = localStorage.getItem(CHATS_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(localStorage.getItem(FONT_SCALE_KEY));
    return saved >= 13 && saved <= 20 ? saved : 15;
  });
  const [shloka, setShloka] = useState(null);
  // Always start on a fresh empty screen when reopening the app / tab
  const [activeChatId, setActiveChatId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [openScan, setOpenScan] = useState(null);
  const [verseReaderRef, setVerseReaderRef] = useState(null);
  const [shareVerse, setShareVerse] = useState(null);
  const [savedAnswerModal, setSavedAnswerModal] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const bottomRef = useRef(null);
  const abortControllerRef = useRef(null);

  const stopIntroAudio = () => {
    introAudioStartedRef.current = false;
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.volume = 1;
    }
  };

  const startIntroAudio = async () => {
    if (!showIntroRef.current) return false;
    const audio = audioRef.current;
    if (!audio) return false;
    audio.volume = 1;
    try {
      await audio.play();
      if (!showIntroRef.current) {
        stopIntroAudio();
        return false;
      }
      introAudioStartedRef.current = true;
      return true;
    } catch {
      return false;
    }
  };

  // Pause audio if the tab is hidden during the intro; resume only while intro is still active
  useEffect(() => {
    const onVisibilityChange = () => {
      const audio = audioRef.current;
      if (!audio) return;
      if (!showIntroRef.current) {
        stopIntroAudio();
        return;
      }
      if (document.hidden) {
        if (!audio.paused) {
          audio.pause();
        }
      } else if (introAudioStartedRef.current && audio.paused) {
        audio.play().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      stopIntroAudio();
    };
  }, []);

  // Guarantee audio is stopped & reset whenever chat screen is active
  useEffect(() => {
    if (!showIntro) {
      stopIntroAudio();
    }
  }, [showIntro]);

  const handleIntroComplete = () => {
    showIntroRef.current = false;
    stopIntroAudio();
    sessionStorage.setItem(INTRO_SEEN_KEY, "1");
    setShowIntro(false);
  };

  const handleReplayIntro = () => {
    stopIntroAudio();
    showIntroRef.current = true;
    setIntroKey((k) => k + 1);
    setShowIntro(true);
  };

  useEffect(() => {
    try {
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(bookmarks));
    } catch {
      // ignore storage quota issues
    }
  }, [bookmarks]);

  useEffect(() => {
    try {
      localStorage.setItem(CHATS_KEY, JSON.stringify(savedChats));
    } catch {
      // ignore storage quota issues
    }
  }, [savedChats]);

  useEffect(() => {
    fetch("/api/shloka-of-the-day")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data) setShloka(data);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  const isBookmarked = (id) => bookmarks.some((b) => b.id === id);

  const toggleBookmark = (item) => {
    setBookmarks((prev) =>
      prev.some((b) => b.id === item.id)
        ? prev.filter((b) => b.id !== item.id)
        : [item, ...prev]
    );
  };

  const removeBookmark = (id) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
  };

  const openBookmark = (bm) => {
    if (bm.kind === "answer") {
      setSavedAnswerModal(bm);
    } else {
      setVerseReaderRef({ chapter: bm.chapter, verse: bm.verse_start ?? bm.verse });
    }
    if (window.innerWidth < 1024) setActiveRightPanel(null);
  };

  const upsertSavedChat = (chatId, msgs) => {
    if (!chatId || !msgs || msgs.length === 0) return;
    const firstUser = msgs.find((m) => m.role === "user");
    const firstQuestion = firstUser?.content?.trim() || "Saved chat";
    const nowIso = new Date().toISOString();
    setSavedChats((prev) => {
      const existing = prev.find((c) => c.id === chatId);
      const record = {
        id: chatId,
        firstQuestion,
        createdAt: existing?.createdAt || nowIso,
        updatedAt: nowIso,
        messages: msgs
      };
      return [record, ...prev.filter((c) => c.id !== chatId)];
    });
  };

  const stopGenerating = (appendNotice = true) => {
    const controller = abortControllerRef.current;
    if (!controller) return;
    abortControllerRef.current = null;
    controller.abort();
    setIsLoading(false);
    if (appendNotice) {
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (!last || last.role !== "user") return prev;
        const stoppedMsg = {
          id: `${Date.now()}-s`,
          role: "assistant",
          content: "*Stopped.*",
          sources: [],
          route: "stopped",
          error: true
        };
        const next = [...prev, stoppedMsg];
        if (activeChatId) upsertSavedChat(activeChatId, next);
        return next;
      });
    }
  };

  const handleOpenChat = (chat) => {
    stopGenerating(false);
    // Save current chat before switching if non-empty
    if (activeChatId && messages.length > 0 && activeChatId !== chat.id) {
      upsertSavedChat(activeChatId, messages);
    }
    setActiveChatId(chat.id);
    setMessages(chat.messages || []);
    setOpenScan(null);
    if (window.innerWidth < 1024) setActiveRightPanel(null);
  };

  const handleDeleteChat = (chatId) => {
    if (activeChatId === chatId) {
      stopGenerating(false);
    }
    setSavedChats((prev) => prev.filter((c) => c.id !== chatId));
    if (activeChatId === chatId) {
      setActiveChatId(null);
      setMessages([]);
      setOpenScan(null);
    }
  };

  const toggleDesktopSidebar = () => {
    setDesktopSidebarOpen((prev) => {
      const next = !prev;
      localStorage.setItem(SIDEBAR_OPEN_KEY, next ? "1" : "0");
      return next;
    });
  };

  const adjustFontSize = (delta) => {
    setFontSize((prev) => {
      const next = Math.min(20, Math.max(13, prev + delta));
      localStorage.setItem(FONT_SCALE_KEY, String(next));
      return next;
    });
  };

  const handleNewChat = () => {
    stopGenerating(false);
    // Save current chat first (never delete it) before starting a fresh chat
    if (messages.length > 0) {
      const idToSave = activeChatId || `chat-${Date.now()}`;
      upsertSavedChat(idToSave, messages);
    }
    setActiveChatId(null);
    setMessages([]);
    setOpenScan(null);
  };

  const submitQuestion = async (rawText) => {
    const question = (rawText ?? input).trim();
    if (!question || isLoading) return;

    setInput("");

    const chatId = activeChatId || `chat-${Date.now()}`;
    if (!activeChatId) setActiveChatId(chatId);

    const historyForRag = messages
      .filter((m) => !m.error)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg = { id: `${Date.now()}-u`, role: "user", content: question };
    const withUser = [...messages, userMsg];
    setMessages(withUser);
    upsertSavedChat(chatId, withUser);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history: historyForRag }),
        signal: controller.signal
      });
      if (abortControllerRef.current !== controller) return;
      const data = await res.json().catch(() => null);
      if (abortControllerRef.current !== controller) return;
      if (!res.ok || !data || !data.answer) {
        throw new Error(FRIENDLY_ERROR);
      }
      const assistantMsg = {
        id: `${Date.now()}-a`,
        role: "assistant",
        content: data.answer,
        sources: data.sources || [],
        verseDetail: data.verse_detail || null,
        route: data.route || null,
        error: data.route === "error"
      };
      const nextMessages = [...withUser, assistantMsg];
      setMessages(nextMessages);
      upsertSavedChat(chatId, nextMessages);
    } catch (err) {
      if (err?.name === "AbortError" || abortControllerRef.current !== controller) {
        return;
      }
      const errorMsg = {
        id: `${Date.now()}-e`,
        role: "assistant",
        content: FRIENDLY_ERROR,
        sources: [],
        error: true
      };
      const nextMessages = [...withUser, errorMsg];
      setMessages(nextMessages);
      upsertSavedChat(chatId, nextMessages);
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
        setIsLoading(false);
      }
    }
  };

  return (
    <>
      {showIntro && (
        <>
          <audio ref={audioRef} loop preload="auto">
            <source src="/assets/intro.mpeg" type="audio/mpeg" />
          </audio>
          <IntroOverlay
            key={introKey}
            onComplete={handleIntroComplete}
            onStartAudio={startIntroAudio}
          />
        </>
      )}

      <div className="app-shell relative flex w-full overflow-hidden bg-[#f1e3c6] text-[#2a1a0e]">
        <Sidebar
          shloka={shloka}
          onNewChat={handleNewChat}
          onReadVerse={(chapter, verse) => setVerseReaderRef({ chapter, verse })}
          onOpenShloka={(s) => setVerseReaderRef({ ...s, verse: s.verse_start, isShlokaOfDay: true })}
          desktopOpen={desktopSidebarOpen}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        {/* Main Chat Area */}
        <main className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-[#f6ead2]">
          {/* Living painting fills the entire main area on BOTH desktop and phone (Share-Card-style soft veil on phone) */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
          >
            <img
              src="/assets/bg.png"
              alt=""
              className="sarathi-painting h-full w-full select-none"
            />
            <div className="sarathi-light absolute inset-0" />
            <div className="sarathi-dust absolute inset-0" />
            <div className="sarathi-vignette absolute inset-0 hidden lg:block" />
            <div className="sarathi-mobile-veil absolute inset-0 lg:hidden" />
          </div>

          <FallingFlora active={true} zIndexClass="z-[5]" />

          {/* Slim see-through header */}
          <header className="sarathi-header relative z-30 flex min-h-12 shrink-0 items-center justify-between gap-2 px-3 py-1.5 sm:px-5">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                aria-label={desktopSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                className="hidden h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862f]/45 bg-[#faf0da]/55 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#faf0da]/80 lg:inline-flex"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setMobileSidebarOpen(true);
                }}
                aria-label="Open sidebar"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862f]/45 bg-[#faf0da]/55 text-[#6b1e1e] lg:hidden"
              >
                <PanelLeft className="h-4 w-4" />
              </button>

              <div className="flex min-w-0 flex-col justify-center leading-tight sm:flex-row sm:items-baseline sm:gap-2.5">
                <span
                  className={`font-heading shrink-0 text-xl font-bold tracking-tight text-[#6b1e1e] ${
                    desktopSidebarOpen ? "lg:hidden" : "inline-block"
                  }`}
                >
                  Gita Sarathi
                </span>
                <span className="truncate font-heading text-[11.5px] font-semibold italic text-[#6b1e1e]/85 sm:text-[13px]">
                  {APP_TAGLINE}
                </span>
              </div>
            </div>

            {/* DESKTOP header controls */}
            <div className="hidden shrink-0 items-center gap-2 lg:flex">
              <button
                type="button"
                onClick={() =>
                  setActiveRightPanel((p) => (p === "bookmarks" ? null : "bookmarks"))
                }
                aria-label="Toggle bookmarks panel"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold ${
                  activeRightPanel === "bookmarks"
                    ? "border-[#6b1e1e]/55 bg-[#6b1e1e]/12 text-[#6b1e1e]"
                    : "border-[#b8862f]/45 bg-[#faf0da]/55 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#faf0da]/80"
                }`}
              >
                <Bookmark
                  className={`h-3.5 w-3.5 ${
                    bookmarks.length > 0 ? "fill-[#b8862f] text-[#b8862f]" : "text-[#b8862f]"
                  }`}
                />
                <span>Bookmarks</span>
                <span className="rounded-full bg-[#6b1e1e]/12 px-1.5 text-[10.5px] font-bold text-[#6b1e1e]">
                  {bookmarks.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() =>
                  setActiveRightPanel((p) => (p === "chats" ? null : "chats"))
                }
                aria-label="Toggle chats panel"
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold ${
                  activeRightPanel === "chats"
                    ? "border-[#6b1e1e]/55 bg-[#6b1e1e]/12 text-[#6b1e1e]"
                    : "border-[#b8862f]/45 bg-[#faf0da]/55 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#faf0da]/80"
                }`}
              >
                <MessageSquare className="h-3.5 w-3.5 text-[#b8862f]" />
                <span>Chats</span>
                <span className="rounded-full bg-[#6b1e1e]/12 px-1.5 text-[10.5px] font-bold text-[#6b1e1e]">
                  {savedChats.length}
                </span>
              </button>

              <div className="inline-flex h-8 items-center overflow-hidden rounded-full border border-[#b8862f]/45 bg-[#faf0da]/55">
                <button
                  type="button"
                  onClick={() => adjustFontSize(-1)}
                  disabled={fontSize <= 13}
                  aria-label="Decrease text size"
                  className="h-full px-2 text-xs font-semibold text-[#6b1e1e] hover:bg-[#faf0da]/80 disabled:opacity-35"
                >
                  A-
                </button>
                <span className="h-4 w-px bg-[#b8862f]/35" />
                <button
                  type="button"
                  onClick={() => adjustFontSize(1)}
                  disabled={fontSize >= 20}
                  aria-label="Increase text size"
                  className="h-full px-2 text-xs font-semibold text-[#6b1e1e] hover:bg-[#faf0da]/80 disabled:opacity-35"
                >
                  A+
                </button>
              </div>

              <button
                type="button"
                onClick={() => setAboutOpen(true)}
                aria-label="About Gita Sarathi"
                title="About"
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#b8862f]/45 bg-[#faf0da]/55 px-2.5 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#faf0da]/80"
              >
                <Info className="h-3.5 w-3.5 text-[#b8862f]" />
                <span>About</span>
              </button>
            </div>

            {/* MOBILE hamburger menu button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? "Close menu" : "Open menu"}
              aria-expanded={mobileMenuOpen}
              className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b8862f]/50 bg-[#faf0da]/65 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#faf0da]/90 lg:hidden"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              {!mobileMenuOpen && (savedChats.length > 0 || bookmarks.length > 0) && (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-[#6b1e1e] ring-1 ring-[#faf0da]"
                />
              )}
            </button>
          </header>

          {/* MOBILE hamburger dropdown menu (Chats, Bookmarks, A-/A+, About) */}
          <div
            className={`fixed inset-0 z-40 lg:hidden ${
              mobileMenuOpen ? "pointer-events-auto" : "pointer-events-none"
            }`}
            aria-hidden={!mobileMenuOpen}
          >
            <div
              onClick={() => setMobileMenuOpen(false)}
              className={`fixed inset-0 bg-[#2b1d12]/30 backdrop-blur-[1px] transition-opacity duration-200 ${
                mobileMenuOpen ? "opacity-100" : "opacity-0"
              }`}
            />
            <div
              className={`absolute right-3 top-14 w-64 origin-top-right rounded-2xl border border-[#b8862f]/60 bg-[#faf0da]/95 p-2.5 text-[#2a1a0e] shadow-2xl backdrop-blur-md transition-all duration-200 ease-out ${
                mobileMenuOpen
                  ? "translate-y-0 scale-100 opacity-100"
                  : "-translate-y-2 scale-95 opacity-0"
              }`}
            >
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setActiveRightPanel((p) => (p === "chats" ? null : "chats"));
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#6b1e1e] hover:bg-[#f1e3c6]/90"
              >
                <span className="inline-flex items-center gap-2.5">
                  <MessageSquare className="h-4 w-4 text-[#b8862f]" />
                  Previous chats
                </span>
                <span className="rounded-full bg-[#6b1e1e]/12 px-2 py-0.5 text-[11px] font-bold text-[#6b1e1e]">
                  {savedChats.length}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setActiveRightPanel((p) => (p === "bookmarks" ? null : "bookmarks"));
                }}
                className="flex w-full items-center justify-between rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#6b1e1e] hover:bg-[#f1e3c6]/90"
              >
                <span className="inline-flex items-center gap-2.5">
                  <Bookmark
                    className={`h-4 w-4 ${
                      bookmarks.length > 0 ? "fill-[#b8862f] text-[#b8862f]" : "text-[#b8862f]"
                    }`}
                  />
                  Bookmarks
                </span>
                <span className="rounded-full bg-[#6b1e1e]/12 px-2 py-0.5 text-[11px] font-bold text-[#6b1e1e]">
                  {bookmarks.length}
                </span>
              </button>

              <div className="my-1.5 h-px bg-[#b8862f]/25" />

              <div className="flex items-center justify-between rounded-xl px-3 py-2">
                <span className="text-xs font-semibold text-[#6b1e1e]">Text size</span>
                <div className="inline-flex h-8 items-center overflow-hidden rounded-full border border-[#b8862f]/50 bg-[#fff8ea]">
                  <button
                    type="button"
                    onClick={() => adjustFontSize(-1)}
                    disabled={fontSize <= 13}
                    aria-label="Decrease text size"
                    className="h-full px-2.5 text-xs font-semibold text-[#6b1e1e] hover:bg-[#f1e3c6] disabled:opacity-35"
                  >
                    A-
                  </button>
                  <span className="px-1.5 text-[11px] font-semibold text-[#2a1a0e]/80">
                    {fontSize}
                  </span>
                  <button
                    type="button"
                    onClick={() => adjustFontSize(1)}
                    disabled={fontSize >= 20}
                    aria-label="Increase text size"
                    className="h-full px-2.5 text-xs font-semibold text-[#6b1e1e] hover:bg-[#f1e3c6] disabled:opacity-35"
                  >
                    A+
                  </button>
                </div>
              </div>

              <div className="my-1.5 h-px bg-[#b8862f]/25" />

              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setAboutOpen(true);
                }}
                className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-[#6b1e1e] hover:bg-[#f1e3c6]/90"
              >
                <Info className="h-4 w-4 text-[#b8862f]" />
                About
              </button>
            </div>
          </div>

          {/* Middle row: chat column + right collapsible bookmarks panel */}
          <div className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
            <div className="flex min-w-0 flex-1 flex-col">
              <div
                className={`flex-1 overflow-y-auto px-4 pb-10 pt-3 sm:px-6 lg:pl-12 lg:pr-10 lg:pt-6 xl:pl-14 ${
                  messages.length > 0 ? "messages-scroll-mask" : "messages-scroll-mask-bottom"
                }`}
              >
                <div className="w-full max-w-[680px] lg:max-w-[540px] xl:max-w-[680px]">
                  {messages.length === 0 ? (
                    <div className="flex flex-col items-start pt-1 lg:pt-6">
                      <div className="parchment-surface w-full max-w-[520px] rounded-[24px] px-6 py-5 sm:px-7 sm:py-6">
                        <h2 className="font-heading text-3xl font-bold tracking-tight text-[#6b1e1e] sm:text-[34px]">
                          Gita Sarathi
                        </h2>
                        <p className="mt-1 text-[15px] font-medium text-[#2a1a0e]">
                          Ask, and let the Gita guide you
                        </p>
                        <div className="mt-3.5 h-px w-12 bg-[#b8862f]/70" />
                        <div className="mt-4 flex flex-wrap gap-2">
                          {EXAMPLE_QUESTIONS.map((q) => (
                            <button
                              key={q}
                              type="button"
                              disabled={isLoading}
                              onClick={() => submitQuestion(q)}
                              className="parchment-chip rounded-full px-3.5 py-1.5 text-left text-[12.5px] font-medium text-[#2a1a0e] disabled:opacity-50"
                            >
                              {q}
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 pb-4 pt-3">
                      {messages.map((msg, idx) => {
                        const prevUserQ =
                          msg.role === "assistant" && idx > 0 && messages[idx - 1].role === "user"
                            ? messages[idx - 1].content
                            : "";
                        return (
                          <div
                            key={msg.id || idx}
                            className={`msg-enter rounded-[22px] px-5 py-4 ${
                              msg.role === "user"
                                ? "parchment-surface-user ml-auto max-w-[86%]"
                                : "parchment-surface-answer"
                            }`}
                          >
                            <div className="mb-2 flex items-center gap-2.5">
                              {msg.role === "assistant" && (
                                <img
                                  src="/assets/krishna_avatar.png"
                                  alt="Krishna"
                                  className="h-8 w-8 rounded-full border border-[#b8862f]/80 object-cover shadow-sm"
                                />
                              )}
                              <h3 className="font-heading text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
                                {msg.role === "user" ? "You" : "Gita Sarathi"}
                              </h3>
                            </div>
                            <FormattedText text={msg.content} fontSize={fontSize} />
                            {msg.role === "assistant" && msg.verseDetail && (
                              <div className="mt-3 space-y-2.5">
                                {msg.verseDetail.requested_parts?.includes("sanskrit") &&
                                  msg.verseDetail.crop_file && (
                                    <div className="rounded-xl border border-[#b8862f]/40 bg-[#f4e6ca]/85 px-4 py-3.5">
                                      <img
                                        src={msg.verseDetail.crop_file}
                                        alt={`Sanskrit Devanagari for ${msg.verseDetail.label}`}
                                        className="shloka-ink mx-auto max-h-40 w-auto object-contain"
                                      />
                                    </div>
                                  )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenScan({
                                      page: msg.verseDetail.pdf_page_start,
                                      label: msg.verseDetail.label
                                    })
                                  }
                                  className="inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/60 bg-[#faf0da]/80 px-3.5 py-1.5 text-xs font-semibold text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#fff8ea]"
                                >
                                  <FileText className="h-3.5 w-3.5 text-[#b8862f]" />
                                  {msg.verseDetail.printed_page_start
                                    ? `View scanned page (p. ${msg.verseDetail.printed_page_start})`
                                    : "View scanned page"}
                                </button>
                              </div>
                            )}
                            {msg.role === "assistant" && !msg.error && msg.route !== "d" && msg.route !== "error" && msg.route !== "identity" && (
                              <>
                                <MessageActions
                                  msg={msg}
                                  userQuestion={prevUserQ}
                                  isBookmarked={isBookmarked}
                                  onToggleBookmark={toggleBookmark}
                                />
                                {msg.sources && msg.sources.length > 0 && (
                                  <SourcesAccordion
                                    sources={msg.sources}
                                    onOpenScan={setOpenScan}
                                    onShareVerse={setShareVerse}
                                    isBookmarked={isBookmarked}
                                    onToggleBookmark={toggleBookmark}
                                  />
                                )}
                              </>
                            )}
                          </div>
                        );
                      })}

                      {isLoading && (
                        <div className="flex flex-wrap items-center gap-2">
                          <div className="parchment-surface inline-flex items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-medium text-[#2a1a0e]">
                            <Loader2 className="h-4 w-4 animate-spin text-[#b8862f]" />
                            Seeking guidance from Bhagavad-gita As It Is...
                          </div>
                          <button
                            type="button"
                            onClick={() => stopGenerating(true)}
                            aria-label="Stop generating"
                            className="inline-flex items-center gap-1.5 rounded-full border border-[#6b1e1e]/55 bg-[#faf0da]/85 px-3.5 py-2 text-xs font-semibold text-[#6b1e1e] shadow-sm hover:border-[#6b1e1e] hover:bg-[#fff8ea]"
                          >
                            <Square className="h-3 w-3 fill-[#6b1e1e]" />
                            Stop
                          </button>
                        </div>
                      )}

                      <div ref={bottomRef} />
                    </div>
                  )}
                </div>
              </div>

              {/* Rounded see-through parchment input bar (always visible immediately above safe area on phones) */}
              <div className="shrink-0 px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-1 sm:px-6 lg:pl-12 lg:pr-10 lg:pb-6 xl:pl-14">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitQuestion();
                  }}
                  className="parchment-surface flex w-full max-w-[680px] items-center gap-2 rounded-full py-1.5 pl-5 pr-2 lg:max-w-[540px] xl:max-w-[680px]"
                >
                  <input
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder="Ask a question or verse (e.g. BG 2.47)"
                    disabled={isLoading}
                    className="min-w-0 flex-1 bg-transparent py-2 text-[14px] font-medium text-[#2a1a0e] placeholder-[#2a1a0e]/60 focus:outline-none sm:text-[14.5px]"
                  />
                  {isLoading ? (
                    <button
                      type="button"
                      onClick={() => stopGenerating(true)}
                      aria-label="Stop generating"
                      title="Stop"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#6b1e1e]/60 bg-[#6b1e1e] text-[#faf0da] shadow-sm hover:bg-[#822626]"
                    >
                      <Square className="h-3.5 w-3.5 fill-[#faf0da]" />
                    </button>
                  ) : (
                    <button
                      type="submit"
                      disabled={!input.trim()}
                      aria-label="Send question"
                      className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6b1e1e] text-[#faf0da] shadow-sm transition hover:bg-[#822626] disabled:opacity-45"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  )}
                </form>
              </div>
            </div>

            <BookmarksPanel
              bookmarks={bookmarks}
              open={activeRightPanel === "bookmarks"}
              onClose={() => setActiveRightPanel(null)}
              onOpenItem={openBookmark}
              onRemoveItem={removeBookmark}
              variant="desktop"
            />
            <ChatsPanel
              chats={savedChats}
              activeChatId={activeChatId}
              open={activeRightPanel === "chats"}
              onClose={() => setActiveRightPanel(null)}
              onOpenChat={handleOpenChat}
              onDeleteChat={handleDeleteChat}
              variant="desktop"
            />
          </div>
        </main>
      </div>

      <BookmarksPanel
        bookmarks={bookmarks}
        open={activeRightPanel === "bookmarks"}
        onClose={() => setActiveRightPanel(null)}
        onOpenItem={openBookmark}
        onRemoveItem={removeBookmark}
        variant="mobile"
      />
      <ChatsPanel
        chats={savedChats}
        activeChatId={activeChatId}
        open={activeRightPanel === "chats"}
        onClose={() => setActiveRightPanel(null)}
        onOpenChat={handleOpenChat}
        onDeleteChat={handleDeleteChat}
        variant="mobile"
      />

      <ScannedPageModal
        pageState={openScan}
        onClose={() => setOpenScan(null)}
        onNavigate={(nextPage) => setOpenScan((prev) => (prev ? { ...prev, page: nextPage } : null))}
      />

      <VerseReaderModal
        verseRef={verseReaderRef}
        onClose={() => setVerseReaderRef(null)}
        onOpenScan={setOpenScan}
        onShareVerse={setShareVerse}
        isBookmarked={isBookmarked}
        onToggleBookmark={toggleBookmark}
      />

      <ShareCardModal
        verse={shareVerse}
        onClose={() => setShareVerse(null)}
      />

      <SavedAnswerModal
        bookmark={savedAnswerModal}
        fontSize={fontSize}
        onClose={() => setSavedAnswerModal(null)}
        onOpenScan={setOpenScan}
        onRemove={removeBookmark}
      />

      <AboutModal
        open={aboutOpen}
        onClose={() => setAboutOpen(false)}
        onReplayIntro={handleReplayIntro}
      />
    </>
  );
}
