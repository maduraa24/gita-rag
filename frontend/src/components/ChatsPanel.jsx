import React from "react";
import { MessageSquare, Trash2, X } from "lucide-react";

function formatChatDate(isoOrMs) {
  if (!isoOrMs) return "";
  try {
    const d = new Date(isoOrMs);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "numeric",
      minute: "2-digit"
    });
  } catch {
    return "";
  }
}

export default function ChatsPanel({
  chats,
  activeChatId,
  open,
  onClose,
  onOpenChat,
  onDeleteChat,
  variant = "both"
}) {
  const panelBody = (
    <div className="parchment-surface-answer flex h-full w-[300px] flex-col overflow-hidden text-[#2a1a0e]">
      <div className="flex items-center justify-between border-b border-[#b8862f]/35 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <MessageSquare className="h-4 w-4 text-[#b8862f]" />
          <h2 className="font-heading text-lg font-bold text-[#6b1e1e]">Chats</h2>
          <span className="rounded-full border border-[#b8862f]/45 bg-[#faf0da]/70 px-2 py-0.5 text-[11px] font-semibold text-[#6b1e1e]">
            {chats.length}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close chats panel"
          className="rounded-lg border border-[#b8862f]/45 bg-[#faf0da]/70 p-1 text-[#6b1e1e] hover:border-[#b8862f] hover:bg-[#fff8ea]"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3.5">
        {chats.length === 0 ? (
          <div className="rounded-xl border border-[#b8862f]/30 bg-[#faf0da]/45 p-4 text-center text-xs font-medium leading-relaxed text-[#2a1a0e]/75">
            No saved chats yet. Your conversations will appear here automatically and when you start a new chat.
          </div>
        ) : (
          chats.map((chat) => {
            const isActive = chat.id === activeChatId;
            const dateStr = formatChatDate(chat.updatedAt || chat.createdAt);
            const msgCount = (chat.messages || []).length;
            return (
              <div
                key={chat.id}
                className={`parchment-source group rounded-xl p-3 transition-all duration-200 hover:border-[#b8862f] ${
                  isActive ? "border-[#6b1e1e]/60 bg-[#fff5e2]/75" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenChat(chat)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      {dateStr && (
                        <span className="text-[10.5px] font-medium text-[#8b5e24]">
                          {dateStr}
                        </span>
                      )}
                      {isActive && (
                        <span className="rounded bg-[#6b1e1e]/12 px-1.5 py-0.5 text-[9.5px] font-semibold uppercase tracking-wide text-[#6b1e1e]">
                          Open
                        </span>
                      )}
                    </div>
                    <div className="font-heading mt-1 line-clamp-2 text-[15px] font-bold leading-snug text-[#6b1e1e] group-hover:underline">
                      {chat.firstQuestion || "Untitled chat"}
                    </div>
                    <p className="mt-1 text-[11px] font-medium text-[#2a1a0e]/70">
                      {msgCount} {msgCount === 1 ? "message" : "messages"}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteChat(chat.id)}
                    aria-label={`Delete chat ${chat.firstQuestion || ""}`}
                    className="shrink-0 rounded-lg p-1.5 text-[#6b1e1e]/60 hover:bg-[#6b1e1e]/10 hover:text-[#6b1e1e]"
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
