import React, { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp, FileText, Loader2, Menu, Send } from "lucide-react";
import FallingFlora from "./components/FallingFlora.jsx";
import IntroOverlay from "./components/IntroOverlay.jsx";
import ScannedPageModal from "./components/ScannedPageModal.jsx";
import Sidebar from "./components/Sidebar.jsx";

const EXAMPLE_QUESTIONS = [
  "Do I have a right to the fruits of my work?",
  "What does the Gita say about the soul changing bodies?",
  "When does the Lord descend to this world?",
  "What can I offer to Krishna with love and devotion?"
];

const INTRO_SESSION_KEY = "gita_intro_done";

function replaceBlessedLord(text) {
  if (!text) return text;
  return text
    .replace(/\bThe Blessed Lord said:/gi, "Krishna said:")
    .replace(/\bthe Blessed Lord\b/gi, "Krishna")
    .replace(/\bBlessed Lord\b/gi, "Krishna");
}

function FormattedText({ text }) {
  const cleaned = replaceBlessedLord(text || "");
  const paragraphs = cleaned.split(/\n{2,}/);
  return (
    <div className="space-y-3 text-[15px] leading-[1.68] text-[#3b2a1a]">
      {paragraphs.map((para, pIdx) => {
        const lines = para.split("\n");
        return (
          <p key={pIdx}>
            {lines.map((line, lIdx) => {
              const parts = line.split(/(\*\*[^*]+\*\*)/g);
              return (
                <React.Fragment key={lIdx}>
                  {parts.map((part, idx) =>
                    part.startsWith("**") && part.endsWith("**") ? (
                      <strong key={idx} className="font-semibold text-[#6b1e1e]">
                        {part.slice(2, -2)}
                      </strong>
                    ) : (
                      <React.Fragment key={idx}>{part}</React.Fragment>
                    )
                  )}
                  {lIdx < lines.length - 1 && <br />}
                </React.Fragment>
              );
            })}
          </p>
        );
      })}
    </div>
  );
}

function SourcesAccordion({ sources, onOpenScan }) {
  const [open, setOpen] = useState(false);
  if (!sources || sources.length === 0) return null;

  return (
    <div className="mt-4 border-t border-[#b8862f]/30 pt-3">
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
            const pageLabel = ps === pe ? `PDF p. ${ps}` : `PDF pp. ${ps}–${pe}`;
            const verseText =
              src.verse_start === src.verse_end
                ? `Ch. ${src.chapter}, v. ${src.verse_start}`
                : `Ch. ${src.chapter}, vv. ${src.verse_start}–${src.verse_end}`;

            return (
              <div
                key={`${src.label}-${idx}`}
                className="rounded-xl border border-[#b8862f]/38 border-l-[3px] border-l-[#b8862f] bg-[#f7ebd2]/75 p-3.5 text-[#3b2a1a]"
              >
                <div className="font-heading text-[15px] font-bold text-[#6b1e1e]">
                  {src.label}{" "}
                  <span className="font-sans text-xs font-normal text-[#3b2a1a]/75">
                    ({verseText}) &middot; {pageLabel}
                  </span>
                </div>
                <p className="mt-1.5 text-[13.5px] leading-relaxed text-[#3b2a1a]">
                  <strong className="font-semibold text-[#6b1e1e]">Translation: </strong>
                  {replaceBlessedLord(src.translation)}
                </p>
                {src.purport_excerpt ? (
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-[#3b2a1a]/90">
                    <strong className="font-semibold text-[#6b1e1e]">Purport excerpt: </strong>
                    {replaceBlessedLord(src.purport_excerpt)}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs italic text-[#3b2a1a]/70">
                    No purport in the book for this verse.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onOpenScan({ page: ps, label: src.label })}
                  className="mt-2.5 inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da] px-3 py-1 text-xs font-medium text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#fff8ea]"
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
  const [shloka, setShloka] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [openScan, setOpenScan] = useState(null);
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

      <div className="relative flex h-screen w-full overflow-hidden bg-[#f1e3c6] text-[#3b2a1a]">
        <Sidebar
          shloka={shloka}
          exampleQuestions={EXAMPLE_QUESTIONS}
          onSelectExample={submitQuestion}
          onClearChat={handleClearChat}
          isLoading={isLoading}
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

          {/* MOBILE: Compact sandalwood top header + painting top banner */}
          <header className="relative z-20 flex shrink-0 items-center justify-between border-b border-[#b8862f]/40 bg-[#f1e3c6] px-4 py-2.5 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e]"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="font-heading text-xl font-bold tracking-tight text-[#6b1e1e]">
              Gita Sarathi
            </h1>
            <div className="w-8" />
          </header>

          <div
            aria-hidden="true"
            className="relative z-0 h-[215px] w-full shrink-0 overflow-hidden sm:h-[265px] lg:hidden"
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
            {/* Full-width scroll container so the scrollbar sits cleanly at the outer edge, not in the middle of the painting */}
            <div
              className={`flex-1 overflow-y-auto px-4 pb-4 pt-3 sm:px-6 lg:pl-12 lg:pr-10 lg:pt-8 xl:pl-14 ${
                messages.length > 0 ? "messages-scroll-mask" : ""
              }`}
            >
              <div className="w-full max-w-[680px] lg:max-w-[540px] xl:max-w-[680px]">
                {messages.length === 0 ? (
                  <div className="flex flex-col items-start pt-1 lg:pt-8">
                    <div className="parchment-surface w-full max-w-[520px] rounded-[24px] px-6 py-5 sm:px-7 sm:py-6">
                      <h2 className="font-heading text-3xl font-bold tracking-tight text-[#6b1e1e] sm:text-[34px]">
                        Gita Sarathi
                      </h2>
                      <p className="mt-1 text-[15px] text-[#3b2a1a]/90">
                        Ask, and let the Gita guide you
                      </p>
                      <div className="mt-3.5 h-px w-12 bg-[#b8862f]/65" />
                      <div className="mt-4 flex flex-wrap gap-2">
                        {EXAMPLE_QUESTIONS.map((q) => (
                          <button
                            key={q}
                            type="button"
                            disabled={isLoading}
                            onClick={() => submitQuestion(q)}
                            className="parchment-chip rounded-full px-3.5 py-1.5 text-left text-[12.5px] font-medium text-[#3b2a1a] disabled:opacity-50"
                          >
                            {q}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 pt-4">
                    {messages.map((msg, idx) => (
                      <div
                        key={idx}
                        className={`rounded-[22px] px-5 py-4 ${
                          msg.role === "user"
                            ? "parchment-surface-user ml-auto max-w-[86%]"
                            : "parchment-surface"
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
                        <FormattedText text={msg.content} />
                        {msg.role === "assistant" && (
                          <SourcesAccordion sources={msg.sources} onOpenScan={setOpenScan} />
                        )}
                      </div>
                    ))}

                    {isLoading && (
                      <div className="parchment-surface inline-flex items-center gap-2.5 rounded-full px-5 py-2.5 text-sm text-[#3b2a1a]">
                        <Loader2 className="h-4 w-4 animate-spin text-[#b8862f]" />
                        Seeking guidance from Bhagavad-gita As It Is...
                      </div>
                    )}

                    <div ref={bottomRef} />
                  </div>
                )}
              </div>
            </div>

            {/* Rounded parchment input bar at bottom of the column */}
            <div className="shrink-0 px-4 pb-5 pt-2 sm:px-6 lg:pl-12 lg:pr-10 lg:pb-6 xl:pl-14">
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
                  className="min-w-0 flex-1 bg-transparent py-2 text-[14px] text-[#3b2a1a] placeholder-[#3b2a1a]/55 focus:outline-none sm:text-[14.5px]"
                />
                <button
                  type="submit"
                  disabled={isLoading || !input.trim()}
                  aria-label="Send question"
                  className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#6b1e1e] text-[#faf0da] shadow-sm transition hover:bg-[#822626] disabled:opacity-40"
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
    </>
  );
}
