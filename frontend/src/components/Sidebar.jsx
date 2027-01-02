import React, { useState } from "react";
import { BookOpen, ExternalLink, Sparkles, SquarePen, X } from "lucide-react";
import { APP_TAGLINE } from "../utils/shareCard.js";

const VERSE_COUNTS = {
  1: 46, 2: 72, 3: 43, 4: 42, 5: 29, 6: 47, 7: 30, 8: 28, 9: 34,
  10: 42, 11: 55, 12: 20, 13: 35, 14: 27, 15: 20, 16: 24, 17: 28, 18: 78
};

function replaceBlessedLord(text) {
  if (!text) return text;
  return text
    .replace(/\bThe Blessed Lord said:/gi, "Krishna said:")
    .replace(/\bthe Blessed Lord\b/gi, "Krishna")
    .replace(/\bBlessed Lord\b/gi, "Krishna");
}

export default function Sidebar({
  shloka,
  onNewChat,
  onReadVerse,
  onOpenShloka,
  desktopOpen,
  mobileOpen,
  onCloseMobile
}) {
  const [chapter, setChapter] = useState(2);
  const [verse, setVerse] = useState(47);

  const maxVerse = VERSE_COUNTS[chapter] || 78;

  const handleChapterChange = (e) => {
    const nextCh = Number(e.target.value);
    setChapter(nextCh);
    if (verse > VERSE_COUNTS[nextCh]) setVerse(1);
  };

  const handleOpenVerse = (e) => {
    e.preventDefault();
    onReadVerse(chapter, Math.min(Math.max(1, Number(verse)), maxVerse));
    if (onCloseMobile) onCloseMobile();
  };

  const content = (
    <div className="flex h-full w-[304px] flex-col justify-between overflow-y-auto bg-[#f1e3c6] px-5 py-6 text-[#2a1a0e]">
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
          <p className="mt-1 font-heading text-[13px] font-semibold italic leading-snug tracking-wide text-[#8b5e24]">
            {APP_TAGLINE}
          </p>
          <div className="mt-2.5 h-px w-16 bg-[#b8862f]/75" />
          <p className="mt-3 text-[13px] font-medium leading-relaxed text-[#2a1a0e]/90">
            Answers are based on Bhagavad-gita As It Is by His Divine Grace A.C. Bhaktivedanta
            Swami Prabhupada. Each answer cites the verses used and links to their scanned pages.
          </p>
        </div>

        {/* Shloka of the Day — clickable to open large centered view */}
        <button
          type="button"
          disabled={!shloka}
          onClick={() => {
            if (shloka && onOpenShloka) {
              onOpenShloka(shloka);
              if (onCloseMobile) onCloseMobile();
            }
          }}
          className="block w-full rounded-xl border border-[#b8862f]/40 bg-[#faf0da]/80 p-4 text-left shadow-[0_6px_20px_-14px_rgba(68,39,14,0.3)] transition hover:border-[#b8862f] hover:bg-[#fff8ea] disabled:cursor-default"
        >
          <h2 className="font-heading flex items-center justify-between gap-2 text-[13px] font-bold tracking-wider text-[#6b1e1e] uppercase">
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[#b8862f]" />
              Shloka of the Day
            </span>
            {shloka && (
              <span className="shrink-0 whitespace-nowrap font-sans text-[10px] font-semibold tracking-normal text-[#8b5e24] normal-case">
                Open →
              </span>
            )}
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
              <p className="mt-2.5 text-[13px] font-medium leading-relaxed text-[#2a1a0e]">
                {replaceBlessedLord(shloka.translation)}
              </p>
            </>
          ) : (
            <p className="mt-1.5 text-xs text-[#2a1a0e]/70">Loading today&apos;s verse...</p>
          )}
        </button>

        {/* Read a verse (no Gemini call) */}
        <form
          onSubmit={handleOpenVerse}
          className="rounded-xl border border-[#b8862f]/40 bg-[#faf0da]/75 p-4 shadow-[0_6px_20px_-14px_rgba(68,39,14,0.25)]"
        >
          <h2 className="font-heading mb-2.5 flex items-center gap-1.5 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
            <BookOpen className="h-3.5 w-3.5 text-[#b8862f]" />
            Read a verse
          </h2>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-[11px] font-semibold text-[#6b1e1e]">
              Chapter
              <select
                value={chapter}
                onChange={handleChapterChange}
                className="mt-1 w-full rounded-lg border border-[#b8862f]/45 bg-[#fff8ea] px-2 py-1.5 text-xs font-medium text-[#2a1a0e] focus:border-[#b8862f] focus:outline-none"
              >
                {Object.keys(VERSE_COUNTS).map((ch) => (
                  <option key={ch} value={ch}>
                    Ch. {ch}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-[11px] font-semibold text-[#6b1e1e]">
              Verse (1–{maxVerse})
              <select
                value={verse}
                onChange={(e) => setVerse(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-[#b8862f]/45 bg-[#fff8ea] px-2 py-1.5 text-xs font-medium text-[#2a1a0e] focus:border-[#b8862f] focus:outline-none"
              >
                {Array.from({ length: maxVerse }, (_, i) => i + 1).map((v) => (
                  <option key={v} value={v}>
                    v. {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <button
            type="submit"
            className="mt-2.5 w-full rounded-lg border border-[#b8862f]/65 bg-[#f1e3c6] px-3 py-1.5 text-xs font-semibold text-[#6b1e1e] transition hover:border-[#6b1e1e]/60 hover:bg-[#fff8ea]"
          >
            Open BG {chapter}.{verse}
          </button>
        </form>

        {/* New chat (saves current chat first) placed ABOVE the tip & credits */}
        <div className="space-y-3 border-t border-[#b8862f]/30 pt-4 text-[12px] font-medium text-[#2a1a0e]/85">
          <button
            type="button"
            onClick={() => {
              onNewChat();
              if (onCloseMobile) onCloseMobile();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-[#b8862f]/65 bg-[#faf0da] px-4 py-2 text-sm font-semibold text-[#6b1e1e] shadow-sm hover:border-[#6b1e1e]/55 hover:bg-[#fff8ea]"
          >
            <SquarePen className="h-4 w-4 text-[#b8862f]" />
            New chat
          </button>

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

          <p className="border-t border-[#b8862f]/25 pt-3 leading-relaxed">
            Made with devotion by Maduraa and Jashwanth
            <br />
            <a
              href="https://github.com/maduraa24/gita-rag"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-0.5 inline-flex items-center gap-1 font-semibold text-[#6b1e1e] underline decoration-[#b8862f]/80 underline-offset-2 transition hover:text-[#8c2d2d]"
            >
              github.com/maduraa24/gita-rag
              <ExternalLink className="h-3 w-3 text-[#b8862f]" />
            </a>
          </p>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop collapsible sidebar with smooth width transition */}
      <aside
        className={`relative z-20 hidden shrink-0 overflow-hidden bg-[#f1e3c6] transition-[width] duration-[260ms] ease-out lg:block ${
          desktopOpen ? "sidebar-gold-divider w-[304px]" : "w-0"
        }`}
      >
        <div
          className={`h-full transition-opacity duration-200 ${
            desktopOpen ? "opacity-100" : "pointer-events-none opacity-0"
          }`}
        >
          {content}
        </div>
      </aside>

      {/* Mobile slide-over drawer */}
      <div
        className={`fixed inset-0 z-50 flex transition-opacity duration-200 lg:hidden ${
          mobileOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
        }`}
        aria-hidden={!mobileOpen}
      >
        <div
          className="fixed inset-0 bg-[#2b1d12]/45 backdrop-blur-[2px] transition-opacity duration-200"
          onClick={onCloseMobile}
        />
        <aside
          className={`sidebar-gold-divider relative z-50 h-full max-w-[86vw] bg-[#f1e3c6] shadow-2xl transition-transform duration-[260ms] ease-out ${
            mobileOpen ? "translate-x-0" : "-translate-x-full"
          }`}
        >
          {content}
        </aside>
      </div>
    </>
  );
}
