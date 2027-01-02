import React from "react";
import { Bookmark, Trash2, X } from "lucide-react";

export function formatPrintedPageLabel(ps, pe) {
  if (!ps && !pe) return "";
  if (ps && pe && ps !== pe) return `Pages ${ps}–${pe}`;
  return `Page ${ps || pe}`;
}

export default function BookmarksPanel({
  bookmarks,
  open,
  onClose,
  onOpenItem,
  onRemoveItem,
  variant = "both"
}) {
  const panelBody = (
    <div className="parchment-surface-answer flex h-full w-[300px] flex-col overflow-hidden text-[#2a1a0e]">
      <div className="flex items-center justify-between border-b border-[#b8862f]/35 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <Bookmark className="h-4 w-4 fill-[#b8862f] text-[#b8862f]" />
          <h2 className="font-heading text-lg font-bold text-[#6b1e1e]">
            Bookmarks
          </h2>
          <span className="rounded-full border border-[#b8862f]/45 bg-[#faf0da]/70 px-2 py-0.5 text-[11px] font-semibold text-[#6b1e1e]">
            {bookmarks.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close bookmarks panel"
          className="rounded-lg border border-[#b8862f]/45 bg-[#faf0da]/70 p-1 text-[#6b1e1e] transition hover:border-[#b8862f]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {bookmarks.length === 0 ? (
          <div className="rounded-xl border border-[#b8862f]/30 bg-[#faf0da]/45 p-4 text-center text-xs font-medium leading-relaxed text-[#2a1a0e]/75">
            No bookmarks yet. Save any answer, source verse, or the Shloka of the Day to revisit it here.
          </div>
        ) : (
          bookmarks.map((bm) => {
            const pageStr = formatPrintedPageLabel(bm.printed_page_start, bm.printed_page_end);
            return (
              <div
                key={bm.id}
                className="parchment-source group rounded-xl p-3 transition hover:border-[#b8862f]"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenItem(bm)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-[#6b1e1e]/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[#6b1e1e]">
                        {bm.kind === "answer" ? "Answer" : "Verse"}
                      </span>
                      {pageStr && (
                        <span className="text-[10.5px] font-medium text-[#2a1a0e]/70">
                          {pageStr}
                        </span>
                      )}
                    </div>
                    <div className="font-heading mt-1 text-[15px] font-bold leading-snug text-[#6b1e1e] group-hover:underline">
                      {bm.title}
                    </div>
                    {bm.snippet && (
                      <p className="mt-1 line-clamp-2 text-[12px] font-medium leading-snug text-[#2a1a0e]/85">
                        {bm.snippet}
                      </p>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveItem(bm.id)}
                    aria-label={`Remove bookmark ${bm.title}`}
                    className="shrink-0 rounded-lg p-1.5 text-[#6b1e1e]/60 transition hover:bg-[#6b1e1e]/10 hover:text-[#6b1e1e]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <>
      {(variant === "both" || variant === "desktop") && (
        <aside
          className={`pointer-events-auto relative z-20 hidden shrink-0 overflow-hidden transition-[width] duration-[260ms] ease-out lg:block ${
            open ? "w-[300px]" : "w-0"
          }`}
          aria-hidden={!open}
        >
          <div
            className={`h-full transition-opacity duration-200 ${
              open ? "opacity-100" : "pointer-events-none opacity-0"
            }`}
          >
            {panelBody}
          </div>
        </aside>
      )}

      {(variant === "both" || variant === "mobile") && (
        <div
          className={`fixed inset-0 z-[60] flex justify-end transition-opacity duration-200 lg:hidden ${
            open ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          }`}
          aria-hidden={!open}
        >
          <div
            className="fixed inset-0 bg-[#2b1d12]/45 backdrop-blur-[2px] transition-opacity duration-200"
            onClick={onClose}
          />
          <aside
            className={`relative z-[60] h-full max-w-[88vw] shadow-2xl transition-transform duration-[260ms] ease-out ${
              open ? "translate-x-0" : "translate-x-full"
            }`}
          >
            {panelBody}
          </aside>
        </div>
      )}
    </>
  );
}
