import React, { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2, X } from "lucide-react";
import useAnimatedPresence from "../utils/useAnimatedPresence.js";

const PAGE_INFO_CACHE = new Map();
const PRELOADED_URLS = new Set();

function preloadImage(url) {
  if (PRELOADED_URLS.has(url)) return;
  PRELOADED_URLS.add(url);
  const img = new Image();
  img.decoding = "async";
  img.src = url;
}

function fetchPageInfo(page) {
  if (PAGE_INFO_CACHE.has(page)) {
    return Promise.resolve(PAGE_INFO_CACHE.get(page));
  }
  return fetch(`/api/page/${page}/info`)
    .then((res) => {
      if (!res.ok) throw new Error("Scanned page could not be found.");
      return res.json();
    })
    .then((data) => {
      PAGE_INFO_CACHE.set(page, data);
      return data;
    });
}

export default function ScannedPageModal({ pageState, onClose, onNavigate }) {
  const { shouldRender, isClosing, displayValue } = useAnimatedPresence(pageState, 220);
  const [info, setInfo] = useState(null);
  const [imgLoadedPage, setImgLoadedPage] = useState(null);
  const [displayedPage, setDisplayedPage] = useState(null);
  const [error, setError] = useState(null);
  const preloadRefs = useRef(new Set());

  const targetPage = displayValue?.page ?? null;

  useEffect(() => {
    if (!targetPage) return;
    let cancelled = false;
    setError(null);

    // Preload current immediately
    preloadImage(`/api/page/${targetPage}`);

    // Use cached info immediately if present so there's zero flicker
    if (PAGE_INFO_CACHE.has(targetPage)) {
      const cached = PAGE_INFO_CACHE.get(targetPage);
      setInfo(cached);
      if (cached.has_prev) {
        preloadImage(`/api/page/${targetPage - 1}`);
        fetchPageInfo(targetPage - 1).catch(() => {});
      }
      if (cached.has_next) {
        preloadImage(`/api/page/${targetPage + 1}`);
        fetchPageInfo(targetPage + 1).catch(() => {});
      }
    } else {
      fetchPageInfo(targetPage)
        .then((data) => {
          if (cancelled) return;
          setInfo(data);
          if (data.has_prev) {
            preloadImage(`/api/page/${targetPage - 1}`);
            fetchPageInfo(targetPage - 1).catch(() => {});
          }
          if (data.has_next) {
            preloadImage(`/api/page/${targetPage + 1}`);
            fetchPageInfo(targetPage + 1).catch(() => {});
          }
        })
        .catch((err) => {
          if (!cancelled) setError(err.message);
        });
    }

    // Track in ref so GC doesn't drop preloads mid-session
    preloadRefs.current.add(targetPage);

    return () => {
      cancelled = true;
    };
  }, [targetPage]);

  useEffect(() => {
    if (!pageState) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && info?.has_prev) onNavigate(pageState.page - 1);
      if (e.key === "ArrowRight" && info?.has_next) onNavigate(pageState.page + 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pageState, info, onClose, onNavigate]);

  if (!shouldRender || !displayValue) return null;

  const printed = info?.printed_page;
  const currentReady = imgLoadedPage === targetPage;
  const showSpinner = !currentReady && !displayedPage && !error;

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
        } flex max-h-[92vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-[#b8862f]/55 bg-[#faf0da] text-[#2a1a0e] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header — printed page number only (never PDF page or file path) */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b8862f]/35 bg-[#f1e3c6] px-4 py-3">
          <div>
            <h3 className="font-heading text-lg font-bold text-[#6b1e1e]">
              {displayValue.label} — Scanned 1972 Edition
            </h3>
            {printed && (
              <p className="text-xs font-medium text-[#2a1a0e]/80 transition-opacity duration-200">
                Page {printed}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!info?.has_prev}
              onClick={() => onNavigate(targetPage - 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#b8862f]/50 bg-[#faf0da] px-2.5 py-1.5 text-xs font-medium text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea] disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4 text-[#b8862f]" />
              Prev
            </button>
            <button
              type="button"
              disabled={!info?.has_next}
              onClick={() => onNavigate(targetPage + 1)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#b8862f]/50 bg-[#faf0da] px-2.5 py-1.5 text-xs font-medium text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea] disabled:opacity-40"
            >
              Next
              <ChevronRight className="h-4 w-4 text-[#b8862f]" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close scanned page viewer"
              className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body — keeps previous page visible under a gentle transition while loading */}
        <div className="relative flex-1 overflow-y-auto bg-[#f7ebd4] p-4 text-center">
          {showSpinner && (
            <div className="flex h-64 items-center justify-center gap-2 text-sm font-medium text-[#2a1a0e]">
              <Loader2 className="h-5 w-5 animate-spin text-[#b8862f]" />
              Rendering scanned page...
            </div>
          )}

          {error && (
            <div className="rounded-lg border border-[#b8862f]/45 bg-[#faf0da] p-4 text-sm font-medium text-[#6b1e1e]">
              {error}
            </div>
          )}

          {!error && (
            <div className="relative mx-auto inline-block min-h-[240px] max-w-full">
              {displayedPage && displayedPage !== targetPage && (
                <img
                  src={`/api/page/${displayedPage}`}
                  alt=""
                  aria-hidden="true"
                  className="mx-auto max-w-full rounded-lg border border-[#b8862f]/45 opacity-85 shadow-md transition-opacity duration-200"
                />
              )}
              <img
                key={targetPage}
                src={`/api/page/${targetPage}`}
                alt={printed ? `${displayValue.label} page ${printed}` : `${displayValue.label} scanned page`}
                onLoad={() => {
                  setImgLoadedPage(targetPage);
                  setDisplayedPage(targetPage);
                }}
                onError={() => setError("Scanned page image could not be loaded.")}
                className={`mx-auto max-w-full rounded-lg border border-[#b8862f]/45 shadow-md transition-opacity duration-[250ms] ease-out ${
                  currentReady
                    ? "relative opacity-100"
                    : displayedPage && displayedPage !== targetPage
                    ? "absolute inset-0 opacity-0"
                    : "opacity-0"
                }`}
              />
              {!currentReady && displayedPage && (
                <div className="pointer-events-none absolute right-3 top-3 inline-flex items-center gap-1.5 rounded-full border border-[#b8862f]/50 bg-[#faf0da]/90 px-2.5 py-1 text-[11px] font-semibold text-[#6b1e1e] shadow-sm">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-[#b8862f]" />
                  Loading…
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
