import React, { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Loader2, Share2, X } from "lucide-react";
import { downloadCard, generateShareCards } from "../utils/shareCard.js";
import useAnimatedPresence from "../utils/useAnimatedPresence.js";

function detectMobile() {
  if (typeof navigator === "undefined") return false;
  return (
    /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || "") ||
    (typeof window !== "undefined" && window.innerWidth < 768)
  );
}

function canShareFilesCheck(card) {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function" ||
    !card?.blob
  ) {
    return false;
  }
  try {
    const file = new File([card.blob], card.filename, { type: "image/png" });
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

export default function ShareCardModal({ verse, onClose }) {
  const { shouldRender, isClosing, displayValue } = useAnimatedPresence(verse, 220);
  const [cards, setCards] = useState([]);
  const [activeIdx, setActiveIdx] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [statusMsg, setStatusMsg] = useState("");
  const [isMobile, setIsMobile] = useState(detectMobile);

  useEffect(() => {
    const onResize = () => setIsMobile(detectMobile());
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  useEffect(() => {
    if (!displayValue) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setCards([]);
    setActiveIdx(0);
    setStatusMsg("");

    const prepare = async () => {
      let enriched = { ...displayValue };
      // Ensure we have the scanned-page crop path if missing (e.g. from older saved items)
      if (!enriched.sanskrit_image && enriched.chapter && (enriched.verse_start ?? enriched.verse)) {
        try {
          const res = await fetch(
            `/api/verse/${enriched.chapter}/${enriched.verse_start ?? enriched.verse}`
          );
          if (res.ok) {
            const full = await res.json();
            enriched = {
              ...full,
              ...enriched,
              sanskrit_image: enriched.sanskrit_image || full.sanskrit_image || null,
              translation: enriched.translation || full.translation || "",
              printed_page_start: enriched.printed_page_start || full.printed_page_start,
              printed_page_end: enriched.printed_page_end || full.printed_page_end
            };
          }
        } catch {
          // proceed without crop if API unavailable
        }
      }

      const generated = await generateShareCards(enriched);
      // Pre-create File objects eagerly so navigator.share() stays synchronous inside the tap gesture
      const withFiles = generated.map((card) => {
        let file = null;
        try {
          file = new File([card.blob], card.filename, { type: "image/png" });
        } catch {
          file = null;
        }
        return { ...card, file };
      });
      if (!cancelled) {
        setCards(withFiles);
        setLoading(false);
      }
    };

    prepare().catch((err) => {
      if (!cancelled) {
        setError(err.message || "Could not create share card.");
        setLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [displayValue]);

  useEffect(() => {
    if (!verse) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") setActiveIdx((i) => Math.max(0, i - 1));
      if (e.key === "ArrowRight") setActiveIdx((i) => Math.min(cards.length - 1, i + 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [verse, cards.length, onClose]);

  if (!shouldRender || !displayValue) return null;

  const activeCard = cards[activeIdx] || null;
  const label = displayValue.label || `BG ${displayValue.chapter}.${displayValue.verse_start ?? displayValue.verse}`;

  const handleDownloadCurrent = () => {
    if (!activeCard) return;
    downloadCard(activeCard);
    setStatusMsg("Image saved.");
    setTimeout(() => setStatusMsg(""), 2000);
  };

  const handleDownloadAll = () => {
    cards.forEach((c, idx) => {
      setTimeout(() => downloadCard(c), idx * 250);
    });
    setStatusMsg(`Saving ${cards.length} images...`);
    setTimeout(() => setStatusMsg(""), 2400);
  };

  const handleShare = () => {
    if (!activeCard) return;

    const files = cards.map((c) => c.file).filter(Boolean);
    const singleFile = activeCard.file ? [activeCard.file] : [];

    // Check if native Web Share API with files is available (requires HTTPS on phones!)
    const canShareApi =
      typeof navigator !== "undefined" &&
      typeof navigator.share === "function" &&
      typeof navigator.canShare === "function" &&
      singleFile.length > 0;

    if (!canShareApi) {
      if (typeof window !== "undefined" && !window.isSecureContext) {
        setStatusMsg(
          "WhatsApp & system share require HTTPS. On this http:// link, tap 'Save image' to share from your gallery (on the HTTPS deployed site, 'Share' opens WhatsApp directly)."
        );
      } else {
        setStatusMsg(
          "Your browser does not support sharing image files directly. Please tap 'Save image' to share from your gallery."
        );
      }
      return;
    }

    let payloadFiles = null;
    try {
      if (files.length > 1 && navigator.canShare({ files })) {
        payloadFiles = files;
      } else if (navigator.canShare({ files: singleFile })) {
        payloadFiles = singleFile;
      }
    } catch {
      payloadFiles = null;
    }

    if (!payloadFiles) {
      setStatusMsg(
        "Direct image sharing is not supported in this browser. Please tap 'Save image' to share from your gallery."
      );
      return;
    }

    // Call navigator.share synchronously within the user tap gesture (maximizes Android/iOS compatibility)
    navigator
      .share({
        title: `${label} — Gita Sarathi`,
        files: payloadFiles
      })
      .then(() => {
        setStatusMsg("Shared.");
        setTimeout(() => setStatusMsg(""), 2000);
      })
      .catch((err) => {
        if (err?.name !== "AbortError") {
          setStatusMsg("Could not open share sheet. Please tap 'Save image' instead.");
        }
      });
  };

  return (
    <div
      className={`${
        isClosing ? "modal-backdrop-exit" : "modal-backdrop-enter"
      } fixed inset-0 z-[70] flex items-center justify-center bg-[#2b1d12]/60 p-3 backdrop-blur-sm sm:p-6`}
      onClick={onClose}
    >
      <div
        className={`${
          isClosing ? "modal-card-exit" : "modal-card-enter"
        } flex max-h-[94vh] w-full max-w-[460px] flex-col overflow-hidden rounded-2xl border border-[#b8862f]/60 bg-[#faf0da] text-[#2a1a0e] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2 border-b border-[#b8862f]/35 bg-[#f1e3c6] px-4 py-3">
          <div>
            <div className="text-[10.5px] font-semibold uppercase tracking-widest text-[#8b5e24]">
              Share Card (1080×1920)
            </div>
            <h3 className="font-heading text-xl font-bold text-[#6b1e1e]">{label}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close share card preview"
            className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Preview body */}
        <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto bg-[#e9d8b6] p-4">
          {loading ? (
            <div className="flex h-[360px] w-full flex-col items-center justify-center gap-2 text-sm font-medium text-[#2a1a0e]">
              <Loader2 className="h-6 w-6 animate-spin text-[#b8862f]" />
              Creating share card...
            </div>
          ) : error ? (
            <div className="rounded-lg border border-[#b8862f]/45 bg-[#faf0da] p-4 text-center text-sm font-medium text-[#6b1e1e]">
              {error}
            </div>
          ) : activeCard ? (
            <>
              <div className="relative flex w-full items-center justify-center">
                <img
                  key={activeCard.filename}
                  src={activeCard.dataUrl}
                  alt={`Share card preview for ${label} (${activeIdx + 1} of ${cards.length})`}
                  className="page-fade-enter max-h-[58vh] w-auto rounded-xl border border-[#b8862f]/55 shadow-xl"
                />
              </div>

              {cards.length > 1 && (
                <div className="mt-3 flex items-center gap-3">
                  <button
                    type="button"
                    disabled={activeIdx === 0}
                    onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 rounded-full border border-[#b8862f]/55 bg-[#faf0da] px-2.5 py-1 text-xs font-semibold text-[#6b1e1e] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    Prev
                  </button>
                  <span className="text-xs font-semibold text-[#6b1e1e]">
                    Card {activeIdx + 1} of {cards.length}
                  </span>
                  <button
                    type="button"
                    disabled={activeIdx === cards.length - 1}
                    onClick={() => setActiveIdx((i) => Math.min(cards.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 rounded-full border border-[#b8862f]/55 bg-[#faf0da] px-2.5 py-1 text-xs font-semibold text-[#6b1e1e] disabled:opacity-40"
                  >
                    Next
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-center gap-2 border-t border-[#b8862f]/35 bg-[#f1e3c6] px-4 py-3">
          {isMobile ? (
            <>
              <button
                type="button"
                disabled={!activeCard || loading}
                onClick={handleShare}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#6b1e1e] px-4 py-2 text-xs font-semibold text-[#faf0da] shadow-sm hover:bg-[#822626] disabled:opacity-45"
              >
                <Share2 className="h-3.5 w-3.5" />
                Share
              </button>
              <button
                type="button"
                disabled={!activeCard || loading}
                onClick={cards.length > 1 ? handleDownloadAll : handleDownloadCurrent}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-[#b8862f]/65 bg-[#faf0da] px-4 py-2 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea] disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5 text-[#b8862f]" />
                {cards.length > 1 ? `Save all (${cards.length})` : "Save image"}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={!activeCard || loading}
                onClick={handleDownloadCurrent}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-[#6b1e1e] px-4 py-2 text-xs font-semibold text-[#faf0da] shadow-sm hover:bg-[#822626] disabled:opacity-45"
              >
                <Download className="h-3.5 w-3.5" />
                {cards.length > 1 ? `Download card ${activeIdx + 1}` : "Download image"}
              </button>
              {cards.length > 1 && (
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleDownloadAll}
                  className="inline-flex items-center justify-center gap-1.5 rounded-full border border-[#b8862f]/65 bg-[#faf0da] px-4 py-2 text-xs font-semibold text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea] disabled:opacity-45"
                >
                  <Download className="h-3.5 w-3.5 text-[#b8862f]" />
                  Download all ({cards.length})
                </button>
              )}
            </>
          )}
          {statusMsg && (
            <span className="w-full text-center text-[11px] font-medium text-[#6b1e1e]">
              {statusMsg}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
