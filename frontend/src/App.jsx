import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  Loader2,
  PanelLeft,
  Send,
  SquarePen,
  ThumbsDown,
  ThumbsUp
} from "lucide-react";
import FallingFlora from "./components/FallingFlora.jsx";
import IntroOverlay from "./components/IntroOverlay.jsx";
import ScannedPageModal from "./components/ScannedPageModal.jsx";
import Sidebar from "./components/Sidebar.jsx";
import VerseReaderModal from "./components/VerseReaderModal.jsx";

const EXAMPLE_QUESTIONS = [
  "Do I have a right to the fruits of my work?",
  "What does the Gita say about the soul changing bodies?",
  "When does the Lord descend to this world?",
  "What can I offer to Krishna with love and devotion?"
];

const INTRO_SESSION_KEY = "gita_intro_done";
const SIDEBAR_OPEN_KEY = "gita_sidebar_open";
const FONT_SCALE_KEY = "gita_font_scale";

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
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Headings (#, ##, ###)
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

    // Unordered list (* item or - item)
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

    // Ordered list (1. item)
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

    // Regular paragraph (combine consecutive plain lines)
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

function MessageActions({ msg, userQuestion }) {
  const [copied, setCopied] = useState(false);
  const [rating, setRating] = useState(msg.feedback || null);

  const handleCopy = async () => {
    const refs = (msg.sources || []).map((s) => {
      const p = s.pdf_page_start === s.pdf_page_end
        ? `p. ${s.pdf_page_start}`
        : `pp. ${s.pdf_page_start}–${s.pdf_page_end}`;
      return `${s.label} (${p})`;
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

function SourcesAccordion({ sources, onOpenScan }) {
  const [open, setOpen] = useState(false);
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-2.5 pt-1">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wide text-[#6b1e1e] transition hover:text-[#8d2d2d]"
      >
        {open ? (
          <ChevronUp className="h-4 w-4 text-[#b8862f]" />
        ) : (
          <ChevronDown className="h-4 w-4 text-[#b8862f]" />
        )}
        Sources ({sources.length} retrieved {sources.length === 1 ? "passage" : "passages"})
      </button>

      {open && (
        <div className="mt-3 space-y-2.5">
          {sources.map((src, idx) => {
            const ps = src.pdf_page_start;
            const pe = src.pdf_page_end;
            const pageLabel = ps === pe ? `Page ${ps}` : `Pages ${ps}–${pe}`;
            const verseText =
              src.verse_start === src.verse_end
                ? `Ch. ${src.chapter}, v. ${src.verse_start}`
                : `Ch. ${src.chapter}, vv. ${src.verse_start}–${src.verse_end}`;

            return (
              <div
                key={`${src.label}-${idx}`}
                className="parchment-source rounded-xl p-3.5 text-[#2a1a0e]"
              >
                <div className="font-heading text-[15px] font-bold text-[#6b1e1e]">
                  {src.label}{" "}
                  <span className="font-sans text-xs font-medium text-[#2a1a0e]/80">
                    ({verseText}) &middot; {pageLabel}
                  </span>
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
                <button
                  type="button"
                  onClick={() => onOpenScan({ page: ps, label: src.label })}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da]/70 px-3 py-1 text-xs font-semibold text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#fff8ea]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#b8862f]" />
                  View scanned page (p. {ps})
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function App() {
  const [introDone, setIntroDone] = useState(
    () =>
      sessionStorage.getItem(INTRO_SESSION_KEY) === "1" ||
      new URLSearchParams(window.location.search).get("intro") === "done"
  );
  const [desktopSidebarOpen, setDesktopSidebarOpen] = useState(() => {
    const saved = localStorage.getItem(SIDEBAR_OPEN_KEY);
    return saved === null ? true : saved === "1";
  });
  const [fontSize, setFontSize] = useState(() => {
    const saved = Number(localStorage.getItem(FONT_SCALE_KEY));
    return saved >= 13 && saved <= 20 ? saved : 15;
  });
  const [shloka, setShloka] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [openScan, setOpenScan] = useState(null);
  const [verseReaderRef, setVerseReaderRef] = useState(null);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  const bottomRef = useRef(null);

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

  const handleCompleteIntro = () => {
    sessionStorage.setItem(INTRO_SESSION_KEY, "1");
    setIntroDone(true);
  };

  const handleClearChat = () => {
    setMessages([]);
    setOpenScan(null);
  };

  const submitQuestion = async (rawText) => {
    const question = (rawText ?? input).trim();
    if (!question || isLoading) return;

    setInput("");

    const historyForRag = messages
      .filter((m) => !m.error)
      .map((m) => ({ role: m.role, content: m.content }));

    setMessages((prev) => [...prev, { role: "user", content: question }]);
    setIsLoading(true);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ question, history: historyForRag })
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.detail || "Unable to get a response right now.");
      }
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content: data.is_busy
            ? "Gemini is currently busy or rate-limited. Please wait a moment and try again."
            : data.answer,
          sources: data.sources || [],
          error: data.error,
          isBusy: Boolean(data.is_busy)
        }
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            err.message ||
            "Something went wrong while contacting the server. Please try again shortly.",
          sources: [],
          error: err.message
        }
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <>
      {!introDone && <IntroOverlay onComplete={handleCompleteIntro} />}

      <div className="relative flex h-screen w-full overflow-hidden bg-[#f1e3c6] text-[#2a1a0e]">
        <Sidebar
          shloka={shloka}
          onClearChat={handleClearChat}
          onReadVerse={(chapter, verse) => setVerseReaderRef({ chapter, verse })}
          desktopOpen={desktopSidebarOpen}
          mobileOpen={mobileSidebarOpen}
          onCloseMobile={() => setMobileSidebarOpen(false)}
        />

        {/* Main Chat Area */}
        <main className="relative flex min-w-0 flex-1 flex-col overflow-hidden bg-[#f6ead2]">
          {/* DESKTOP: Living painting fills the entire main area, anchored bottom-right */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-0 hidden overflow-hidden lg:block"
          >
            <img
              src="/assets/bg.png"
              alt=""
              className="sarathi-painting h-full w-full select-none"
            />
            <div className="sarathi-light absolute inset-0" />
            <div className="sarathi-dust absolute inset-0" />
            <div className="sarathi-vignette absolute inset-0" />
          </div>

          {/* Very few slow edge petals scoped strictly to the painting margins */}
          {introDone && <FallingFlora active={true} zIndexClass="z-[5]" />}

          {/* Slim see-through header */}
          <header className="sarathi-header relative z-20 flex h-12 shrink-0 items-center justify-between px-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              {/* Desktop sidebar collapse toggle */}
              <button
                type="button"
                onClick={toggleDesktopSidebar}
                aria-label={desktopSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
                className="hidden h-8 w-8 items-center justify-center rounded-lg border border-[#b8862f]/45 bg-[#faf0da]/55 text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#faf0da]/80 lg:inline-flex"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
              {/* Mobile drawer toggle */}
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open sidebar"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#b8862f]/45 bg-[#faf0da]/55 text-[#6b1e1e] lg:hidden"
              >
                <PanelLeft className="h-4 w-4" />
              </button>

              {/* Show "Gita Sarathi" ONLY when the sidebar is closed (always on mobile since drawer starts closed) */}
              <span
                className={`font-heading text-xl font-bold tracking-tight text-[#6b1e1e] ${
                  desktopSidebarOpen ? "lg:hidden" : "inline-block"
                }`}
              >
                Gita Sarathi
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex h-8 items-center gap-1.5 rounded-full border border-[#b8862f]/45 bg-[#faf0da]/55 px-3 text-xs font-semibold text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#faf0da]/80"
              >
                <SquarePen className="h-3.5 w-3.5 text-[#b8862f]" />
                <span>New chat</span>
              </button>

              <div className="inline-flex h-8 items-center overflow-hidden rounded-full border border-[#b8862f]/45 bg-[#faf0da]/55">
                <button
                  type="button"
                  onClick={() => adjustFontSize(-1)}
                  disabled={fontSize <= 13}
                  aria-label="Decrease text size"
                  className="h-full px-2 text-xs font-semibold text-[#6b1e1e] transition hover:bg-[#faf0da]/80 disabled:opacity-35"
                >
                  A-
                </button>
                <span className="h-4 w-px bg-[#b8862f]/35" />
                <button
                  type="button"
                  onClick={() => adjustFontSize(1)}
                  disabled={fontSize >= 20}
                  aria-label="Increase text size"
                  className="h-full px-2 text-xs font-semibold text-[#6b1e1e] transition hover:bg-[#faf0da]/80 disabled:opacity-35"
                >
                  A+
                </button>
              </div>
            </div>
          </header>

          {/* MOBILE: Painting top banner */}
          <div
            aria-hidden="true"
            className="relative z-0 h-[195px] w-full shrink-0 overflow-hidden sm:h-[245px] lg:hidden"
          >
            <img
              src="/assets/bg.png"
              alt=""
              className="sarathi-painting-banner h-full w-full select-none"
            />
            <div className="sarathi-banner-fade absolute inset-0" />
          </div>

          {/* Chat Column: anchored left/center on desktop (max-width 680px), leaving the chariot clear */}
          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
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
                          key={idx}
                          className={`rounded-[22px] px-5 py-4 ${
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
                          {msg.role === "assistant" && !msg.error && (
                            <>
                              <MessageActions msg={msg} userQuestion={prevUserQ} />
                              <SourcesAccordion sources={msg.sources} onOpenScan={setOpenScan} />
                            </>
                          )}
                        </div>
                      );
                    })}

                    {isLoading && (
                      <div className="parchment-surface inline-flex items-center gap-2.5 rounded-full px-5 py-2.5 text-sm font-medium text-[#2a1a0e]">
                        <Loader2 className="h-4 w-4 animate-spin text-[#b8862f]" />
                        Seeking guidance from Bhagavad-gita As It Is...
                      </div>
                    )}

                    <div ref={bottomRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Rounded see-through parchment input bar */}
            <div className="shrink-0 px-4 pb-5 pt-1 sm:px-6 lg:pl-12 lg:pr-10 lg:pb-6 xl:pl-14">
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
                <button
                  type="submit"
                  disabled={isLoading || !input.trim()}
                  aria-label="Send question"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6b1e1e] text-[#faf0da] shadow-sm transition hover:bg-[#822626] disabled:opacity-45"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </div>
          </div>
        </main>
      </div>

      <ScannedPageModal
        pageState={openScan}
        onClose={() => setOpenScan(null)}
        onNavigate={(nextPage) => setOpenScan((prev) => (prev ? { ...prev, page: nextPage } : null))}
      />

      <VerseReaderModal
        verseRef={verseReaderRef}
        onClose={() => setVerseReaderRef(null)}
        onOpenScan={setOpenScan}
      />
    </>
  );
}
