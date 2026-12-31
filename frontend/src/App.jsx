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
    <div className="gita-text-shadow space-y-3 text-[16px] leading-relaxed text-[#ffd228]">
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
                      <strong key={idx} className="font-heading tracking-wide text-[#ffd228]">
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
    <div className="mt-4 border-t border-[#ffd228]/50 pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="gita-text-shadow inline-flex items-center gap-1.5 text-sm text-[#ffd228] hover:opacity-85"
      >
        {open ? (
          <ChevronUp className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
        ) : (
          <ChevronDown className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
        )}
        Sources ({sources.length} retrieved {sources.length === 1 ? "passage" : "passages"})
      </button>

      {open && (
        <div className="mt-3 space-y-3">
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
                className="gita-text-shadow rounded-xl border border-[#ffd228] border-l-4 bg-[#0b1f3f]/25 p-3.5 text-[#ffd228]"
              >
                <div className="font-heading text-sm text-[#ffd228]">
                  {src.label} ({verseText}) &middot; {pageLabel}
                </div>
                <p className="mt-1.5 text-[15px] leading-relaxed text-[#ffd228]">
                  <strong className="font-heading text-xs uppercase tracking-wide text-[#ffd228]">
                    Translation:{" "}
                  </strong>
                  {replaceBlessedLord(src.translation)}
                </p>
                {src.purport_excerpt ? (
                  <p className="mt-1.5 text-xs leading-relaxed text-[#ffd228]">
                    <strong className="font-heading text-[#ffd228]">Purport excerpt: </strong>
                    {replaceBlessedLord(src.purport_excerpt)}
                  </p>
                ) : (
                  <p className="mt-1.5 text-xs italic text-[#ffd228]">
                    No purport in the book for this verse.
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => onOpenScan({ page: ps, label: src.label })}
                  className="gita-text-shadow mt-2.5 inline-flex items-center gap-1.5 rounded-lg border border-[#ffd228] bg-[#0b1f3f]/30 px-3 py-1.5 text-xs text-[#ffd228] transition hover:bg-[#0b1f3f]/50"
                >
                  <FileText className="gita-icon-shadow h-3.5 w-3.5 text-[#ffd228]" />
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

      <div className="gita-gradient relative flex h-screen w-full overflow-hidden text-[#ffd228]">
        {/* Falling feathers & flowers IN FRONT of boxes and text on chat screen only */}
        {introDone && <FallingFlora active={true} zIndexClass="z-40" />}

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
        <main className="relative z-10 flex min-w-0 flex-1 flex-col bg-transparent">
          {/* Mobile top bar */}
          <header className="gita-text-shadow flex items-center justify-between border-b border-[#ffd228]/70 bg-transparent px-4 py-3 lg:hidden">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open menu"
              className="rounded-lg border border-[#ffd228] bg-[#0b1f3f]/25 px-2 py-1.5 text-[#ffd228]"
            >
              <Menu className="gita-icon-shadow h-5 w-5 text-[#ffd228]" />
            </button>
            <h1 className="font-heading text-base text-[#ffd228]">Bhagavad-gita As It Is</h1>
            <div className="w-8" />
          </header>

          {/* Messages scroll area */}
          <div className="flex-1 overflow-y-auto px-4 py-6 sm:px-8">
            <div className="mx-auto max-w-3xl space-y-5">
              {messages.length === 0 ? (
                <div className="gita-text-shadow p-4 sm:p-6">
                  <h2 className="font-heading text-2xl text-[#ffd228] sm:text-3xl">
                    Ask a question about Bhagavad-gita As It Is
                  </h2>
                  <p className="mt-2 text-base text-[#ffd228]">
                    Explore verses, purports, and life teachings grounded in the 1972 edition.
                  </p>
                  <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
                    {EXAMPLE_QUESTIONS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        disabled={isLoading}
                        onClick={() => submitQuestion(q)}
                        className="gita-text-shadow rounded-xl border border-[#ffd228] bg-[#0b1f3f]/20 p-4 text-left text-sm text-[#ffd228] transition hover:bg-[#0b1f3f]/40"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                messages.map((msg, idx) => (
                  <div
                    key={idx}
                    className={`rounded-2xl border border-[#ffd228] bg-[#0b1f3f]/25 px-5 py-4 backdrop-blur-[2px] ${
                      msg.role === "user" ? "ml-auto max-w-[85%]" : ""
                    }`}
                  >
                    <div className="mb-2 flex items-center gap-2.5">
                      {msg.role === "assistant" && (
                        <img
                          src="/assets/krishna_avatar.png"
                          alt="Krishna"
                          className="h-8 w-8 rounded-full border border-[#ffd228] object-cover"
                        />
                      )}
                      <h3 className="font-heading gita-text-shadow text-xs tracking-wider text-[#ffd228] uppercase">
                        {msg.role === "user" ? "You" : "Bhagavad-gita As It Is"}
                      </h3>
                    </div>
                    <FormattedText text={msg.content} />
                    {msg.role === "assistant" && (
                      <SourcesAccordion sources={msg.sources} onOpenScan={setOpenScan} />
                    )}
                  </div>
                ))
              )}

              {isLoading && (
                <div className="gita-text-shadow flex items-center gap-2.5 rounded-2xl border border-[#ffd228] bg-[#0b1f3f]/25 px-5 py-4 text-sm text-[#ffd228]">
                  <Loader2 className="gita-icon-shadow h-4 w-4 animate-spin text-[#ffd228]" />
                  Searching Bhagavad-gita As It Is and preparing your answer...
                </div>
              )}

              <div ref={bottomRef} />
            </div>
          </div>

          {/* Input Bar */}
          <div className="border-t border-[#ffd228]/50 bg-transparent px-4 py-4 sm:px-8">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                submitQuestion();
              }}
              className="mx-auto flex max-w-3xl items-center gap-2 rounded-2xl border-[2px] border-[#ffd228] bg-[#0b1f3f]/30 px-4 py-2 backdrop-blur-[2px]"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask a question or enter a verse (e.g. BG 2.47)..."
                disabled={isLoading}
                className="gita-text-shadow min-w-0 flex-1 bg-transparent py-1.5 text-[15px] text-[#ffd228] placeholder-[#ffd228]/80 focus:outline-none"
              />
              <button
                type="submit"
                disabled={isLoading || !input.trim()}
                aria-label="Send question"
                className="inline-flex items-center justify-center rounded-xl border border-[#ffd228] bg-[#0b1f3f]/50 p-2.5 text-[#ffd228] transition hover:bg-[#0b1f3f]/75 disabled:opacity-40"
              >
                <Send className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
              </button>
            </form>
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
