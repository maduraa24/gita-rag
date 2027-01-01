import React, { useEffect, useState } from "react";
import { FileText, Loader2, X } from "lucide-react";

export default function VerseReaderModal({ verseRef, onClose, onOpenScan }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!verseRef) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/verse/${verseRef.chapter}/${verseRef.verse}`)
      .then((res) => {
        if (!res.ok) throw new Error(`Verse ${verseRef.chapter}.${verseRef.verse} not found.`);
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
  }, [verseRef]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!verseRef) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2b1d12]/50 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#b8862f]/55 bg-[#faf0da] text-[#2a1a0e] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-2 border-b border-[#b8862f]/35 bg-[#f1e3c6] px-5 py-3.5">
          <div>
            <h3 className="font-heading text-xl font-bold text-[#6b1e1e]">
              {data ? data.label : `BG ${verseRef.chapter}.${verseRef.verse}`}
            </h3>
            {data && (
              <p className="text-xs font-medium text-[#2a1a0e]/75">
                {data.pdf_page_start === data.pdf_page_end
                  ? `Page ${data.pdf_page_start}`
                  : `Pages ${data.pdf_page_start}–${data.pdf_page_end}`}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {data && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenScan({ page: data.pdf_page_start, label: data.label });
                }}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/55 bg-[#faf0da] px-3 py-1.5 text-xs font-semibold text-[#6b1e1e] transition hover:border-[#b8862f] hover:bg-[#fff8ea]"
              >
                <FileText className="h-3.5 w-3.5 text-[#b8862f]" />
                View scanned page
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close verse reader"
              className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] transition hover:border-[#b8862f]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5 text-[15px] font-medium leading-relaxed text-[#2a1a0e]">
          {loading ? (
            <div className="flex h-40 items-center justify-center gap-2 text-sm text-[#2a1a0e]">
              <Loader2 className="h-5 w-5 animate-spin text-[#b8862f]" />
              Loading verse...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-[#b8862f]/45 bg-[#f7ebd2] p-4 text-sm text-[#6b1e1e]">
              {error}
            </div>
          ) : (
            <>
              <div>
                <h4 className="font-heading mb-1.5 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
                  Translation
                </h4>
                <p className="font-serif text-[18px] leading-relaxed text-[#2a1a0e]">
                  {data.translation}
                </p>
              </div>
              <div className="border-t border-[#b8862f]/30 pt-4">
                <h4 className="font-heading mb-2 text-sm font-bold tracking-wider text-[#6b1e1e] uppercase">
                  Purport
                </h4>
                {data.purport ? (
                  <div className="space-y-3 text-[14.5px] font-medium leading-relaxed text-[#2a1a0e]">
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
