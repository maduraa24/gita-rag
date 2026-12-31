import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";

export default function ScannedPageModal({ pageState, onClose, onNavigate }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!pageState) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/page/${pageState.page}/info`)
      .then((res) => {
        if (!res.ok) throw new Error(`Page ${pageState.page} not found in page_map.json`);
        return res.json();
      })
      .then((data) => {
        if (!cancelled) {
          setInfo(data);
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
  }, [pageState]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!pageState) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0b1f3f]/75 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="gita-gradient gita-text-shadow flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border-2 border-[#ffd228] text-[#ffd228] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#ffd228]/70 bg-[#0b1f3f]/30 px-4 py-3">
          <div>
            <h3 className="font-heading text-base text-[#ffd228]">
              {pageState.label} — Scanned 1972 Edition
            </h3>
            {info && (
              <p className="text-xs text-[#ffd228]">
                Continuous page {info.page} ({info.pdf}, p. {info.pdf_page})
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!info?.has_prev || loading}
              onClick={() => onNavigate(pageState.page - 1)}
              className="gita-text-shadow inline-flex items-center gap-1 rounded-lg border border-[#ffd228] bg-[#0b1f3f]/30 px-2.5 py-1.5 text-xs text-[#ffd228] transition hover:bg-[#0b1f3f]/50 disabled:opacity-40"
            >
              <ChevronLeft className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
              Prev
            </button>
            <button
              type="button"
              disabled={!info?.has_next || loading}
              onClick={() => onNavigate(pageState.page + 1)}
              className="gita-text-shadow inline-flex items-center gap-1 rounded-lg border border-[#ffd228] bg-[#0b1f3f]/30 px-2.5 py-1.5 text-xs text-[#ffd228] transition hover:bg-[#0b1f3f]/50 disabled:opacity-40"
            >
              Next
              <ChevronRight className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scanned page viewer"
              className="rounded-lg border border-[#ffd228] bg-[#0b1f3f]/30 p-1.5 text-[#ffd228] transition hover:bg-[#0b1f3f]/50"
            >
              <X className="gita-icon-shadow h-4 w-4 text-[#ffd228]" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 text-center">
          {loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm text-[#ffd228]">
              <Loader2 className="gita-icon-shadow h-5 w-5 animate-spin text-[#ffd228]" />
              Rendering scanned page...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-[#ffd228] bg-[#0b1f3f]/30 p-4 text-sm text-[#ffd228]">
              {error}
            </div>
          ) : (
            <img
              src={`/api/page/${pageState.page}`}
              alt={`${pageState.label} scanned page ${pageState.page}`}
              className="mx-auto max-w-full rounded-lg border border-[#ffd228] shadow-md"
            />
          )}
        </div>
      </div>
    </div>
  );
}
