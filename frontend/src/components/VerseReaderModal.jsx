import React, { useEffect, useState } from "react";
import { Bookmark, FileText, Loader2, Share2, X } from "lucide-react";
import { formatPrintedPageLabel } from "./BookmarksPanel.jsx";
import useAnimatedPresence from "../utils/useAnimatedPresence.js";

export default function VerseReaderModal({
  verseRef,
  onClose,
  onOpenScan,
  onShareVerse,
  isBookmarked,
  onToggleBookmark
}) {
  const { shouldRender, isClosing, displayValue } = useAnimatedPresence(verseRef, 220);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!displayValue) return;
    // If full verse data was passed directly (e.g. Shloka of the Day), render immediately!
    if (displayValue.translation !== undefined && displayValue.purport !== undefined) {
      setData(displayValue);
      setLoading(false);
      setError(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setData(null);
    fetch(`/api/verse/${displayValue.chapter}/${displayValue.verse}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Verse ${displayValue.chapter}.${displayValue.verse} not found.`);
        return res.json();
      })
      .then((json) => {
        if (!cancelled) {
          setData(json);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.message);
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [displayValue]);

  useEffect(() => {
    if (!verseRef) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [verseRef, onClose]);

  if (!shouldRender || !displayValue) return null;

  const ch = data?.chapter ?? displayValue.chapter;
  const vs = data?.verse_start ?? displayValue.verse;
  const ve = data?.verse_end ?? displayValue.verse;
  const verseHeading =
    vs === ve ? `Chapter ${ch}, Verse ${vs}` : `Chapter ${ch}, Verses ${vs}–${ve}`;
  const label = data?.label || (vs === ve ? `BG ${ch}.${vs}` : `BG ${ch}.${vs}–${ve}`);
  const pageText = data ? formatPrintedPageLabel(data.printed_page_start, data.printed_page_end) : "";
  const saved = data ? isBookmarked(`verse:${ch}:${vs}-${ve}`) : false;

  const handleBookmarkClick = () => {
    if (!data) return;
    onToggleBookmark({
      id: `verse:${ch}:${vs}-${ve}`,
      kind: "verse",
      title: label,
      snippet: data.translation,
      chapter: ch,
      verse: vs,
      verse_start: vs,
      verse_end: ve,
      pdf_page_start: data.pdf_page_start,
      pdf_page_end: data.pdf_page_end,
      printed_page_start: data.printed_page_start,
      printed_page_end: data.printed_page_end,
      sanskrit_image: data.sanskrit_image || null
    });
  };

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
        } flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#b8862f]/60 bg-[#faf0da] text-[#2a1a0e] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#b8862f]/35 bg-[#f1e3c6] px-5 py-4">
          <div>
            {displayValue.isShlokaOfDay && (
              <div className="text-[10.5px] font-semibold uppercase tracking-widest text-[#8b5e24]">
                Shloka of the Day
              </div>
            )}
            <h3 className="font-heading text-2xl font-bold leading-tight text-[#6b1e1e]">
              {verseHeading}
            </h3>
            {pageText && (
              <p className="mt-0.5 text-xs font-medium text-[#2a1a0e]/75">{pageText}</p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data && (
              <>
                <button
                  type="button"
                  onClick={handleBookmarkClick}
                  aria-label={saved ? "Remove bookmark" : "Bookmark verse"}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                    saved
                      ? "border-[#6b1e1e]/60 bg-[#6b1e1e]/12 text-[#6b1e1e]"
                      : "border-[#b8862f]/55 bg-[#faf0da] text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
                  }`}
                >
                  <Bookmark className={`h-3.5 w-3.5 ${saved ? "fill-[#6b1e1e]" : "text-[#b8862f]"}`} />
                  {saved ? "Saved" : "Bookmark"}
                </button>
                {onShareVerse && (
                  <button
                    type="button"
                    onClick={() =>
                      onShareVerse({
                        chapter: ch,
                        verse_start: vs,
                        verse_end: ve,
                        label,
                        translation: data.translation,
                        sanskrit_image: data.sanskrit_image || null,
                        printed_page_start: data.printed_page_start,
                        printed_page_end: data.printed_page_end
                      })
                    }
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da] px-3 py-1.5 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
                  >
                    <Share2 className="h-3.5 w-3.5 text-[#b8862f]" />
                    Share
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenScan({ page: data.pdf_page_start, label });
                  }}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da] px-3 py-1.5 text-xs font-semibold text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#fff8ea]"
                >
                  <FileText className="h-3.5 w-3.5 text-[#b8862f]" />
                  View scanned page
                </button>
              </>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close verse view"
              className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] transition hover:border-[#b8862f]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-6 text-[15.5px] font-medium leading-relaxed text-[#2a1a0e]">
          {error ? (
            <div className="rounded-lg border border-[#b8862f]/45 bg-[#f7ebd2] p-4 text-sm text-[#6b1e1e]">
              {error}
            </div>
          ) : loading || !data ? (
            <div className="flex h-44 items-center justify-center gap-2 text-sm text-[#2a1a0e]">
              <Loader2 className="h-5 w-5 animate-spin text-[#b8862f]" />
              Loading verse...
            </div>
          ) : (
            <>
              {data.sanskrit_image && (
                <div className="rounded-xl border border-[#b8862f]/35 bg-[#f4e6ca] px-4 py-4">
                  <img
                    src={data.sanskrit_image}
                    alt={`Sanskrit Devanagari for ${label}`}
                    className="shloka-ink mx-auto max-h-36 w-auto object-contain"
                  />
                </div>
              )}

              <div>
                <h4 className="font-heading mb-1.5 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
                  Translation
                </h4>
                <p className="font-serif text-[20px] leading-relaxed text-[#2a1a0e]">
                  {data.translation}
                </p>
              </div>

              <div className="border-t border-[#b8862f]/30 pt-5">
                <h4 className="font-heading mb-2.5 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
                  Purport
                </h4>
                {data.purport ? (
                  <div className="space-y-3.5 text-[15px] font-medium leading-[1.72] text-[#2a1a0e]">
                    {data.purport.split(/\n{2,}/).map((p, i) => (
                      <p key={i}>{p}</p>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm italic text-[#2a1a0e]/70">
                    No purport in the book for this verse.
                  </p>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
