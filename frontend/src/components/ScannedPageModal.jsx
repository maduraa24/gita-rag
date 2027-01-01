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
        if (!res.ok) throw new Error("Scanned page could not be found.");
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

  const printed = info?.printed_page;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#2b1d12]/55 p-3 backdrop-blur-sm sm:p-6"
      onClick={onClose}
    >
      <div
        className="flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#b8862f]/55 bg-[#faf0da] text-[#2a1a0e] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — printed page number only (never PDF page or file path) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b8862f]/35 bg-[#f1e3c6] px-4 py-3">
          <div>
            <h3 className="font-heading text-lg font-bold text-[#6b1e1e]">
              {pageState.label} — Scanned 1972 Edition
            </h3>
            {printed && (
              <p className="text-xs font-medium text-[#2a1a0e]/80">
                Page {printed}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!info?.has_prev || loading}
              onClick={() => onNavigate(pageState.page - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#b8862f]/50 bg-[#faf0da] px-2.5 py-1.5 text-xs font-medium text-[#6b1e1e] transition hover:border-[#b8862f] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4 text-[#b8862f]" />
              Prev
            </button>
            <button
              type="button"
              disabled={!info?.has_next || loading}
              onClick={() => onNavigate(pageState.page + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#b8862f]/50 bg-[#faf0da] px-2.5 py-1.5 text-xs font-medium text-[#6b1e1e] transition hover:border-[#b8862f] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4 text-[#b8862f]" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scanned page viewer"
              className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] transition hover:border-[#b8862f]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto bg-[#f7ebd4] p-4 text-center">
          {loading ? (
            <div className="flex h-64 items-center justify-center gap-2 text-sm font-medium text-[#2a1a0e]">
              <Loader2 className="h-5 w-5 animate-spin text-[#b8862f]" />
              Rendering scanned page...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-[#b8862f]/45 bg-[#faf0da] p-4 text-sm font-medium text-[#6b1e1e]">
              {error}
            </div>
          ) : (
            <img
              src={`/api/page/${pageState.page}`}
              alt={printed ? `${pageState.label} page ${printed}` : `${pageState.label} scanned page`}
              className="mx-auto max-w-full rounded-lg border border-[#b8862f]/45 shadow-md"
            />
          )}
        </div>
      </div>
    </div>
  );
}
