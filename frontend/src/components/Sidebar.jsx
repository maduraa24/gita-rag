import React from "react";
import { BookOpen, ExternalLink, RotateCcw, Sparkles, X } from "lucide-react";

function replaceBlessedLord(text) {
  if (!text) return text;
  return text
    .replace(/\bThe Blessed Lord said:/gi, "Krishna said:")
    .replace(/\bthe Blessed Lord\b/gi, "Krishna")
    .replace(/\bBlessed Lord\b/gi, "Krishna");
}

export default function Sidebar({
  shloka,
  exampleQuestions,
  onSelectExample,
  onClearChat,
  isLoading,
  mobileOpen,
  onCloseMobile
}) {
  const content = (
    <div className="gita-text-shadow flex h-full flex-col justify-between overflow-y-auto bg-transparent px-5 py-6 text-[#ffd228]">
      <div className="space-y-5">
        {/* Title & Description */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-heading text-xl tracking-tight text-[#ffd228]">
              Bhagavad-gita As It Is
            </h1>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close sidebar"
                className="rounded-lg border border-[#ffd228] bg-[#0b1f3f]/25 p-1.5 text-[#ffd228] hover:bg-[#0b1f3f]/45 lg:hidden"
              >
                <X className="gita-icon-shadow h-5 w-5" />
              </button>
            )}
          </div>
          <div className="mt-2 h-0.5 w-14 rounded-full bg-[#ffd228]" />
          <p className="mt-3 text-sm leading-relaxed text-[#ffd228]">
            Answers are based on Bhagavad-gita As It Is by His Divine Grace A.C. Bhaktivedanta
            Swami Prabhupada. Each answer cites the verses used and links to their pages in the
            scanned 1972 edition.
          </p>
        </div>

        {/* Shloka of the Day */}
        <div className="rounded-xl border border-[#ffd228] bg-[#0b1f3f]/20 p-4 shadow-sm backdrop-blur-[2px]">
          <h2 className="font-heading flex items-center gap-1.5 text-xs tracking-wider text-[#ffd228] uppercase">
            <Sparkles className="gita-icon-shadow h-3.5 w-3.5 text-[#ffd228]" />
            SHLOKA OF THE DAY
          </h2>
          {shloka ? (
            <>
              <div className="mt-1.5 text-sm font-bold text-[#ffd228]">
                {shloka.verse_start === shloka.verse_end
                  ? `Chapter ${shloka.chapter}, Verse ${shloka.verse_start}`
                  : `Chapter ${shloka.chapter}, Verses ${shloka.verse_start}–${shloka.verse_end}`}
              </div>
              {shloka.sanskrit_image && (
                <div className="mt-2 rounded-lg border border-[#ffd228]/60 bg-[#0b1f3f]/20 p-2">
                  <img
                    src={shloka.sanskrit_image}
                    alt={`Sanskrit Devanagari for ${shloka.label}`}
                    className="gita-icon-shadow mx-auto max-h-28 w-auto object-contain"
                  />
                </div>
              )}
              <p className="mt-2 text-[15px] leading-relaxed text-[#ffd228]">
                {replaceBlessedLord(shloka.translation)}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-xs text-[#ffd228]">Loading today&apos;s verse...</p>
          )}
        </div>

        {/* Example Questions */}
        <div>
          <h2 className="font-heading mb-2.5 flex items-center gap-1.5 text-xs tracking-wider text-[#ffd228] uppercase">
            <BookOpen className="gita-icon-shadow h-3.5 w-3.5 text-[#ffd228]" />
            Example questions
          </h2>
          <div className="space-y-2">
            {exampleQuestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={isLoading}
                onClick={() => {
                  onSelectExample(q);
                  if (onCloseMobile) onCloseMobile();
                }}
                className="gita-text-shadow w-full rounded-lg border border-[#ffd228] bg-[#0b1f3f]/20 px-3 py-2 text-left text-xs text-[#ffd228] transition hover:bg-[#0b1f3f]/40 disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Tip + Credits */}
        <div className="space-y-2 border-t border-[#ffd228]/50 pt-4 text-xs text-[#ffd228]">
          <p className="leading-relaxed">
            <span className="font-heading">Tip:</span> Ask natural questions or look up a verse
            directly (e.g., <code>BG 2.47</code>, <code>chapter 2 verse 47</code>, or{" "}
            <code>1.17</code>).
          </p>
          <p className="pt-1 leading-relaxed">
            Made with devotion by Maduraa and Jashwanth
            <br />
            <a
              href="https://github.com/maduraa24/gita-rag"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex items-center gap-1 text-[#ffd228] underline decoration-[#ffd228] underline-offset-2 hover:opacity-90"
            >
              github.com/maduraa24/gita-rag
              <ExternalLink className="gita-icon-shadow h-3 w-3 text-[#ffd228]" />
            </a>
          </p>
        </div>
      </div>

      {/* Clear chat anchored at bottom */}
      <div className="mt-6 border-t border-[#ffd228]/50 pt-4">
        <button
          type="button"
          onClick={() => {
            onClearChat();
            if (onCloseMobile) onCloseMobile();
          }}
          className="gita-text-shadow flex w-full items-center justify-center gap-2 rounded-lg border-2 border-[#ffd228] bg-[#0b1f3f]/25 px-4 py-2 text-sm text-[#ffd228] transition hover:bg-[#0b1f3f]/45"
        >
          <RotateCcw className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
          Clear chat
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside className="relative z-20 hidden w-80 shrink-0 border-r border-[#ffd228]/70 bg-transparent lg:block">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#0b1f3f]/70 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="gita-gradient relative z-50 h-full w-80 max-w-[85vw] border-r border-[#ffd228] shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
