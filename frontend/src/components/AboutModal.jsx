import React, { useEffect } from "react";
import { ExternalLink, Play, X } from "lucide-react";
import { APP_TAGLINE } from "../utils/shareCard.js";
import useAnimatedPresence from "../utils/useAnimatedPresence.js";

export default function AboutModal({ open, onClose, onReplayIntro }) {
  const { shouldRender, isClosing } = useAnimatedPresence(open, 220);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!shouldRender) return null;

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
        } flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#b8862f]/60 bg-[#faf0da] text-[#2a1a0e] shadow-2xl`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-[#b8862f]/35 bg-[#f1e3c6] px-5 py-3.5">
          <div>
            <h3 className="font-heading text-2xl font-bold leading-none text-[#6b1e1e]">
              About Gita Sarathi
            </h3>
            <p className="mt-1 font-heading text-xs font-semibold italic text-[#8b5e24]">
              {APP_TAGLINE}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close about dialog"
            className="rounded-lg border border-[#b8862f]/50 bg-[#faf0da] p-1.5 text-[#6b1e1e] hover:border-[#b8862f]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5 text-sm leading-relaxed text-[#2a1a0e]">
          <p>
            Answers are grounded strictly in <em>Bhagavad-gita As It Is</em> by His Divine Grace
            A.C. Bhaktivedanta Swami Prabhupada (1972 edition). Every answer cites the retrieved
            verses and links directly to the scanned book pages.
          </p>

          <section className="space-y-2.5 rounded-xl border border-[#b8862f]/35 bg-[#f7ebd2]/75 px-4 py-3.5 text-[13px] leading-relaxed text-[#2a1a0e]">
            <h4 className="font-heading text-lg font-bold leading-snug text-[#6b1e1e]">
              How Gita Sarathi answers
            </h4>
            <p>
              Arjuna stood confused on the battlefield and turned to his charioteer for guidance. Gita Sarathi, named after that charioteer, is here to help you find Krishna’s words when you have a question.
            </p>
            <p>
              Gita Sarathi is built using Retrieval-Augmented Generation (RAG). When you ask something, it first searches Bhagavad-gita As It Is for the most relevant verses and purports, by meaning as well as by words. An AI service then writes an answer from those passages.
            </p>
            <p>
              Answers are designed to stay grounded in the book. Verses are cited so that you can check them, the scanned page is one click away, and questions unrelated to the Gita are politely declined.
            </p>
            <p>
              This is a humble study aid. It can make mistakes, and it does not replace reading the book or learning from a spiritual master. For anything important, please verify with the original page.
            </p>
          </section>

          <div className="rounded-xl border border-[#b8862f]/35 bg-[#f7ebd2] px-4 py-3 text-xs font-medium text-[#2a1a0e]">
            Made with devotion by <strong className="text-[#6b1e1e]">Maduraa and Jashwanth</strong>
            <br />
            <a
              href="https://github.com/maduraa24/gita-rag"
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 inline-flex items-center gap-1 font-semibold text-[#6b1e1e] underline decoration-[#b8862f]/80 underline-offset-2 hover:text-[#8c2d2d]"
            >
              github.com/maduraa24/gita-rag
              <ExternalLink className="h-3 w-3 text-[#b8862f]" />
            </a>
          </div>

          <button
            type="button"
            onClick={() => {
              onClose();
              onReplayIntro();
            }}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-[#b8862f]/75 bg-[#6b1e1e] px-5 py-2.5 text-sm font-semibold text-[#faf0da] shadow-sm transition hover:bg-[#822626]"
          >
            <Play className="h-4 w-4 fill-[#faf0da]" />
            Replay intro
          </button>
        </div>
      </div>
    </div>
  );
}
