import React, { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";

export default function IntroOverlay({ onComplete, onScreenChange }) {
  const prefersReducedMotion = useReducedMotion();
  const audioRef = useRef(null);
  const touchStartRef = useRef(null);
  const lockRef = useRef(false);
  const screenRef = useRef(1);

  const [screen, setScreen] = useState(1);
  const [curtainsOpen, setCurtainsOpen] = useState(false);
  const [curtainsReady, setCurtainsReady] = useState(false);
  const [audioStarted, setAudioStarted] = useState(false);

  useEffect(() => {
    screenRef.current = screen;
    if (screen !== 1) {
      stopAudio();
    }
    if (onScreenChange) onScreenChange(screen);
  }, [screen, onScreenChange]);

  const stopAudio = () => {
    const audio = audioRef.current;
    if (audio) {
      audio.pause();
      audio.currentTime = 0;
      audio.removeAttribute("src");
      audio.load();
    }
  };

  const tryPlayAudio = () => {
    if (screenRef.current !== 1) return;
    const audio = audioRef.current;
    if (!audio || audioStarted) return;
    const p = audio.play();
    if (p && typeof p.then === "function") {
      p.then(() => {
        if (screenRef.current !== 1) {
          stopAudio();
          return;
        }
        setAudioStarted(true);
      }).catch(() => {});
    }
  };

  const finishIntro = () => {
    screenRef.current = 4;
    stopAudio();
    onComplete();
  };

  useEffect(() => {
    tryPlayAudio();
    const onFirstGesture = (e) => {
      if (screenRef.current !== 1) return;
      if (e.target && e.target.closest("[data-skip-intro]")) return;
      tryPlayAudio();
    };
    window.addEventListener("pointerdown", onFirstGesture, { capture: true });
    window.addEventListener("keydown", onFirstGesture, { capture: true });
    return () => {
      window.removeEventListener("pointerdown", onFirstGesture, { capture: true });
      window.removeEventListener("keydown", onFirstGesture, { capture: true });
      stopAudio();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Open curtains when entering Screen 2
  useEffect(() => {
    if (screen !== 2) return;
    const openTimer = setTimeout(
      () => setCurtainsOpen(true),
      prefersReducedMotion ? 10 : 120
    );
    const readyTimer = setTimeout(
      () => setCurtainsReady(true),
      prefersReducedMotion ? 50 : 1550
    );
    return () => {
      clearTimeout(openTimer);
      clearTimeout(readyTimer);
    };
  }, [screen, prefersReducedMotion]);

  // Scroll, swipe, and keyboard handlers
  useEffect(() => {
    const handleAdvance = () => {
      if (lockRef.current) return;
      if (screen === 1) {
        lockRef.current = true;
        screenRef.current = 2;
        stopAudio();
        setScreen(2);
        setTimeout(() => {
          lockRef.current = false;
        }, 650);
      } else if (screen === 2 && curtainsReady) {
        lockRef.current = true;
        setScreen(3);
        setTimeout(() => {
          lockRef.current = false;
        }, 650);
      } else if (screen === 3) {
        lockRef.current = true;
        finishIntro();
      }
    };

    const onWheel = (e) => {
      if (Math.abs(e.deltaY) > 10 || Math.abs(e.deltaX) > 10) {
        handleAdvance();
      }
    };
    const onTouchStart = (e) => {
      if (e.touches && e.touches.length > 0) {
        touchStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY
        };
      }
    };
    const onTouchEnd = (e) => {
      if (!touchStartRef.current || !e.changedTouches || e.changedTouches.length === 0) return;
      const dy = touchStartRef.current.y - e.changedTouches[0].clientY;
      const dx = touchStartRef.current.x - e.changedTouches[0].clientX;
      touchStartRef.current = null;
      if (Math.abs(dy) > 25 || Math.abs(dx) > 25) {
        handleAdvance();
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === " ") {
        handleAdvance();
      }
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("keydown", onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen, curtainsReady]);

  return (
    <div className="fixed inset-0 z-50 overflow-hidden bg-[#060914] select-none">
      <audio ref={audioRef} src="/assets/intro.mpeg" loop preload="auto" />

      {/* Top controls */}
      <div className="fixed top-4 right-4 z-[80] flex items-center justify-end pointer-events-none">
        <button
          type="button"
          data-skip-intro
          onClick={finishIntro}
          className="pointer-events-auto rounded-full border border-white/40 bg-[#0b1f4d]/80 px-4 py-1.5 text-xs font-medium text-white shadow-lg backdrop-blur-md transition hover:bg-[#153675]"
        >
          Skip intro
        </button>
      </div>

      <AnimatePresence mode="wait">
        {screen === 1 && (
          <motion.div
            key="screen-1"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.7 }}
            className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#060914]"
          >
            <img
              src="/assets/vishwarupa.jpeg"
              alt=""
              aria-hidden="true"
              className={`absolute inset-0 h-full w-full object-cover blur-2xl brightness-[0.42] saturate-125 ${
                prefersReducedMotion ? "" : "animate-slow-zoom"
              }`}
            />
            <motion.img
              src="/assets/vishwarupa.jpeg"
              alt="Vishwarupa"
              initial={{ scale: 1 }}
              animate={prefersReducedMotion ? { scale: 1 } : { scale: 1.045 }}
              transition={{ duration: 16, ease: "easeInOut", repeat: Infinity, repeatType: "reverse" }}
              className="relative z-10 h-full w-full object-contain drop-shadow-[0_16px_48px_rgba(0,0,0,0.75)]"
            />
            <div className="pointer-events-none fixed bottom-5 left-1/2 z-20 -translate-x-1/2 rounded-full border border-white/20 bg-[#060914]/70 px-4 py-1.5 text-xs tracking-wide text-white/90 backdrop-blur-md">
              Scroll or swipe to continue
            </div>
          </motion.div>
        )}

        {screen === 2 && (
          <motion.div
            key="screen-2"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.6 }}
            className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#140406]"
          >
            <img
              src="/assets/radha_krishna.jpeg"
              alt="Sri Sri Radha Krishna"
              className="relative z-10 h-full w-full object-contain"
            />

            <motion.div
              aria-hidden="true"
              initial={{ x: "0%" }}
              animate={{ x: curtainsOpen ? "-102%" : "0%" }}
              transition={{ duration: prefersReducedMotion ? 0.05 : 1.4, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-y-0 left-0 z-30 w-[50.5vw] border-r-[3px] border-[#d4a64a] shadow-[inset_0_0_48px_rgba(0,0,0,0.7)]"
              style={{
                background:
                  "repeating-linear-gradient(90deg, #650710 0px, #9b0b18 24px, #4a040a 48px, #8c0915 72px)"
              }}
            />
            <motion.div
              aria-hidden="true"
              initial={{ x: "0%" }}
              animate={{ x: curtainsOpen ? "102%" : "0%" }}
              transition={{ duration: prefersReducedMotion ? 0.05 : 1.4, ease: [0.22, 1, 0.36, 1] }}
              className="pointer-events-none fixed inset-y-0 right-0 z-30 w-[50.5vw] border-l-[3px] border-[#d4a64a] shadow-[inset_0_0_48px_rgba(0,0,0,0.7)]"
              style={{
                background:
                  "repeating-linear-gradient(90deg, #650710 0px, #9b0b18 24px, #4a040a 48px, #8c0915 72px)"
              }}
            />

            <AnimatePresence>
              {curtainsReady && (
                <motion.div
                  initial={{ opacity: 0, y: 12 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.4 }}
                  className="fixed right-5 bottom-5 z-40 flex flex-col items-end gap-2"
                >
                  <button
                    type="button"
                    onClick={() => setScreen(3)}
                    className="rounded-full border-2 border-[#f2c97d] bg-[#0b1f4d]/90 px-8 py-2.5 font-serif text-lg font-semibold tracking-wide text-white shadow-2xl backdrop-blur-md transition hover:scale-105 hover:bg-[#153675]"
                  >
                    Enter
                  </button>
                  <span className="pointer-events-none rounded-full bg-[#060914]/75 px-3.5 py-1 text-xs text-white/90 backdrop-blur-sm">
                    Scroll, swipe, or click Enter
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        )}

        {screen === 3 && (
          <motion.div
            key="screen-3"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.1 : 0.7 }}
            className="relative flex h-full w-full flex-col items-center justify-between overflow-hidden bg-[#1b1206] px-4 pt-12 pb-5 sm:px-8 sm:pt-14 sm:pb-6"
          >
            {/* Subtle blurred copy behind Prabhupada */}
            <img
              src="/assets/prabhupada.jpeg"
              alt=""
              aria-hidden="true"
              className="absolute inset-0 h-full w-full object-cover blur-2xl brightness-[0.38] saturate-125"
            />
            <div className="relative z-10 flex min-h-0 w-full flex-1 items-center justify-center">
              <img
                src="/assets/prabhupada.jpeg"
                alt="His Divine Grace A.C. Bhaktivedanta Swami Prabhupada"
                className="max-h-full max-w-full rounded-lg object-contain shadow-2xl"
              />
            </div>
            <div className="relative z-20 mt-3 flex shrink-0 flex-col items-center gap-2.5 text-center">
              <p className="max-w-3xl font-serif text-lg font-semibold tracking-wide text-[#f7dca0] drop-shadow sm:text-2xl">
                All Glories to Sri Sri Radha Krishna Chandra and Srila Prabhupada
              </p>
              <button
                type="button"
                onClick={finishIntro}
                className="rounded-full border-2 border-[#f2c97d] bg-[#0b1f4d]/90 px-8 py-2 font-serif text-lg font-semibold tracking-wide text-white shadow-2xl backdrop-blur-md transition hover:scale-105 hover:bg-[#153675]"
              >
                Enter
              </button>
              <span className="pointer-events-none text-xs text-white/85">
                Scroll, swipe, or click Enter
              </span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
