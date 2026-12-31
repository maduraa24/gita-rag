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
    <div className="flex h-full flex-col justify-between overflow-y-auto bg-[#f1e3c6] px-5 py-6 text-[#3b2a1a]">
      <div className="space-y-5">
        {/* Title & Description */}
        <div>
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-heading text-[26px] font-bold leading-none tracking-tight text-[#6b1e1e]">
              Gita Sarathi
            </h1>
            {onCloseMobile && (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close sidebar"
                className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] transition hover:border-[#b8862f] lg:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
          <p className="mt-1 font-heading text-xs font-medium italic tracking-wide text-[#8b5e24]">
            Bhagavad-gita As It Is
          </p>
          <div className="mt-2.5 h-px w-16 bg-[#b8862f]/75" />
          <p className="mt-3 text-[13px] leading-relaxed text-[#3b2a1a]/90">
            Answers are based on Bhagavad-gita As It Is by His Divine Grace A.C. Bhaktivedanta
            Swami Prabhupada. Each answer cites the verses used and links to their pages in the
            scanned 1972 edition.
          </p>
        </div>

        {/* Shloka of the Day */}
        <div className="rounded-xl border border-[#b8862f]/40 bg-[#faf0da]/80 p-4 shadow-[0_6px_20px_-14px_rgba(68,39,14,0.3)]">
          <h2 className="font-heading flex items-center gap-1.5 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
            <Sparkles className="h-3.5 w-3.5 text-[#b8862f]" />
            Shloka of the Day
          </h2>
          {shloka ? (
            <>
              <div className="mt-1.5 text-xs font-semibold text-[#6b1e1e]">
                {shloka.verse_start === shloka.verse_end
                  ? `Chapter ${shloka.chapter}, Verse ${shloka.verse_start}`
                  : `Chapter ${shloka.chapter}, Verses ${shloka.verse_start}–${shloka.verse_end}`}
              </div>
              {shloka.sanskrit_image && (
                <div className="mt-2.5 rounded-lg border border-[#b8862f]/30 bg-[#f7ebd2] px-2.5 py-2">
                  <img
                    src={shloka.sanskrit_image}
                    alt={`Sanskrit Devanagari for ${shloka.label}`}
                    className="shloka-ink mx-auto max-h-24 w-auto object-contain"
                  />
                </div>
              )}
              <p className="mt-2.5 text-[13px] leading-relaxed text-[#3b2a1a]">
                {replaceBlessedLord(shloka.translation)}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-xs text-[#3b2a1a]/70">Loading today&apos;s verse...</p>
          )}
        </div>

        {/* Example Questions */}
        <div>
          <h2 className="font-heading mb-2.5 flex items-center gap-1.5 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
            <BookOpen className="h-3.5 w-3.5 text-[#b8862f]" />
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
                className="w-full rounded-lg border border-[#b8862f]/38 bg-[#faf0da]/75 px-3 py-2 text-left text-[12.5px] leading-snug text-[#3b2a1a] transition hover:border-[#b8862f] hover:bg-[#faf0da] disabled:opacity-50"
              >
                {q}
              </button>
            ))}
          </div>
        </div>

        {/* Tip + Credits */}
        <div className="space-y-2 border-t border-[#b8862f]/30 pt-4 text-[12px] text-[#3b2a1a]/85">
          <p className="leading-relaxed">
            <span className="font-semibold text-[#6b1e1e]">Tip:</span> Ask natural questions or
            look up a verse directly (e.g.,{" "}
            <code className="rounded bg-[#faf0da] px-1 py-0.5 text-[11px] text-[#6b1e1e]">
              BG 2.47
            </code>
            ,{" "}
            <code className="rounded bg-[#faf0da] px-1 py-0.5 text-[11px] text-[#6b1e1e]">
              chapter 2 verse 47
            </code>
            , or{" "}
            <code className="rounded bg-[#faf0da] px-1 py-0.5 text-[11px] text-[#6b1e1e]">
              1.17
            </code>
            ).
          </p>
          <p className="pt-1 leading-relaxed">
            Made with devotion by Maduraa and Jashwanth
            <br />
            <a
              href="https://github.com/maduraa24/gita-rag"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex items-center gap-1 font-medium text-[#6b1e1e] underline decoration-[#b8862f]/80 underline-offset-2 transition hover:text-[#8c2d2d]"
            >
              github.com/maduraa24/gita-rag
              <ExternalLink className="h-3 w-3 text-[#b8862f]" />
            </a>
          </p>
        </div>
      </div>

      {/* Clear chat anchored at bottom */}
      <div className="mt-6 border-t border-[#b8862f]/30 pt-4">
        <button
          type="button"
          onClick={() => {
            onClearChat();
            if (onCloseMobile) onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#b8862f]/65 bg-[#faf0da] px-4 py-2 text-sm font-medium text-[#6b1e1e] shadow-sm transition hover:border-[#6b1e1e]/55 hover:bg-[#fff8ea]"
        >
          <RotateCcw className="h-4 w-4 text-[#b8862f]" />
          Clear chat
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar: solid pastel sandalwood + soft gold divider */}
      <aside className="sidebar-gold-divider relative z-20 hidden w-[300px] shrink-0 bg-[#f1e3c6] lg:block xl:w-[316px]">
        {content}
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-[#2b1d12]/45 backdrop-blur-[2px]"
            onClick={onCloseMobile}
          />
          <aside className="sidebar-gold-divider relative z-50 h-full w-80 max-w-[86vw] bg-[#f1e3c6] shadow-2xl">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
