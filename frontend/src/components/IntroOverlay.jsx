import React, { useEffect, useMemo, useRef, useState } from "react";

const TOTAL_MS = 6000;
const COLLAGE_START_S = 0.5;
const COLLAGE_END_S = 4.5;
const SHINE_START_S = 4.5;
const SHINE_END_S = 5.2;
const RUSH_START_S = 5.2;
const LOGO_IN_END_S = 1.0;

const PIC_URLS = Array.from({ length: 22 }, (_, i) => `/assets/intro/pic${i + 1}.jpg`);

// Accelerating pop-in times between 0.5s and 4.5s (larger gaps early, faster finish)
const PIC_TIMES = PIC_URLS.map((_, i) => {
  const progress = i / (PIC_URLS.length - 1);
  return COLLAGE_START_S + (COLLAGE_END_S - COLLAGE_START_S) * (1 - Math.pow(1 - progress, 1.65));
});

// Hand-tuned slots for WIDE screens (landscape.jpg)
// Avoids logo (x: 27..73%, y: 31..78%) and Krishna's face (x: 41..59%, y: 2..27%)
const LANDSCAPE_SLOTS = [
  { x: 10, y: 15, w: 13.5, h: 21, r: -1.5 }, // 1 top-left
  { x: 89, y: 15, w: 14.0, h: 22, r: 1.4 },  // 2 top-right
  { x: 11, y: 60, w: 13.0, h: 22, r: 1.2 },  // 3 mid-left
  { x: 89, y: 58, w: 13.5, h: 22, r: -1.3 }, // 4 mid-right
  { x: 25, y: 13, w: 11.5, h: 19, r: 1.1 },  // 5 upper-left-center
  { x: 75, y: 13, w: 11.5, h: 19, r: -1.2 }, // 6 upper-right-center
  { x: 12, y: 88, w: 14.5, h: 19, r: -1.0 }, // 7 bottom-far-left
  { x: 88, y: 88, w: 14.5, h: 19, r: 1.0 },  // 8 bottom-far-right
  { x: 8,  y: 38, w: 12.0, h: 21, r: -1.8 }, // 9 left-wing-upper
  { x: 92, y: 37, w: 12.0, h: 20, r: 1.7 },  // 10 right-wing-upper
  { x: 29, y: 89, w: 12.0, h: 17, r: 0.9 },  // 11 bottom-left-mid
  { x: 71, y: 89, w: 12.0, h: 17, r: -0.9 }, // 12 bottom-right-mid
  { x: 21, y: 40, w: 10.5, h: 19, r: 1.4 },  // 13 inner-left-upper
  { x: 79, y: 40, w: 10.5, h: 19, r: -1.4 }, // 14 inner-right-upper
  { x: 43, y: 89, w: 11.0, h: 16, r: -0.6 }, // 15 bottom-center-left
  { x: 57, y: 89, w: 11.0, h: 16, r: 0.7 },  // 16 bottom-center-right
  { x: 20, y: 69, w: 10.5, h: 18, r: -1.2 }, // 17 inner-left-lower
  { x: 80, y: 68, w: 10.5, h: 18, r: 1.2 },  // 18 inner-right-lower
  { x: 35, y: 11, w: 8.5,  h: 15, r: -1.0 }, // 19 near-crown-left (safe)
  { x: 65, y: 11, w: 8.5,  h: 15, r: 1.0 },  // 20 near-crown-right (safe)
  { x: 5,  y: 74, w: 10.0, h: 19, r: 1.5 },  // 21 far-left-low
  { x: 95, y: 74, w: 10.0, h: 19, r: -1.5 }  // 22 far-right-low
];

// Hand-tuned slots for TALL screens (portrait.png)
// Logo sits at center x:50%, y:25% (covers roughly x:7..93%, y:13..37%)
// Vishnu's reclining figure & face sit at y:39..64% (face strictly x:62..86%, y:41..56%)
const PORTRAIT_SLOTS = [
  { x: 14, y: 6,  w: 24, h: 11, r: -1.5 }, // 1 top-row
  { x: 86, y: 6,  w: 24, h: 11, r: 1.4 },  // 2 top-row
  { x: 15, y: 74, w: 26, h: 13, r: 1.2 },  // 3 below-vishnu left
  { x: 85, y: 73, w: 26, h: 13, r: -1.2 }, // 4 below-vishnu right
  { x: 38, y: 6,  w: 22, h: 11, r: 0.9 },  // 5 top-row
  { x: 62, y: 6,  w: 22, h: 11, r: -0.9 }, // 6 top-row
  { x: 50, y: 75, w: 28, h: 13, r: -0.7 }, // 7 below-vishnu center
  { x: 14, y: 89, w: 25, h: 13, r: -1.1 }, // 8 bottom-row
  { x: 86, y: 89, w: 25, h: 13, r: 1.1 },  // 9 bottom-row
  { x: 38, y: 89, w: 23, h: 13, r: 0.8 },  // 10 bottom-row
  { x: 62, y: 89, w: 23, h: 13, r: -0.8 }, // 11 bottom-row
  { x: 10, y: 46, w: 19, h: 12, r: -1.6 }, // 12 left margin mid (safe from Vishnu)
  { x: 10, y: 59, w: 19, h: 12, r: 1.4 },  // 13 left margin low (safe from Vishnu)
  { x: 28, y: 67, w: 21, h: 10, r: -0.9 }, // 14 lower-left
  { x: 72, y: 66, w: 21, h: 10, r: 0.9 },  // 15 lower-right (below Vishnu face)
  { x: 50, y: 66, w: 20, h: 10, r: 0.6 },  // 16 lower-center
  { x: 24, y: 97, w: 24, h: 10, r: -1.0 }, // 17 very bottom edge
  { x: 50, y: 97, w: 24, h: 10, r: 0.5 },  // 18 very bottom edge
  { x: 76, y: 97, w: 24, h: 10, r: 1.0 },  // 19 very bottom edge
  { x: 27, y: 82, w: 20, h: 11, r: 1.3 },  // 20 mid-lower fill
  { x: 73, y: 81, w: 20, h: 11, r: -1.3 }, // 21 mid-lower fill
  { x: 50, y: 83, w: 18, h: 10, r: -0.5 }  // 22 mid-lower center
];

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - clamp01(t), 3);
}

function easeInCubic(t) {
  const c = clamp01(t);
  return c * c * c;
}

function easeInOutQuad(t) {
  const c = clamp01(t);
  return c < 0.5 ? 2 * c * c : 1 - Math.pow(-2 * c + 2, 2) / 2;
}

function preloadImage(src, timeoutMs = 8000) {
  return new Promise((resolve) => {
    const img = new Image();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const timer = setTimeout(finish, timeoutMs);
    img.onload = () => {
      clearTimeout(timer);
      if (typeof img.decode === "function") {
        img.decode().catch(() => {}).finally(finish);
      } else {
        finish();
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      finish();
    };
    img.src = src;
  });
}

export default function IntroOverlay({ onComplete, onStartAudio }) {
  const [isWide, setIsWide] = useState(() => window.innerWidth >= window.innerHeight);
  const [ready, setReady] = useState(false);
  const [progress, setProgress] = useState(0);
  const [elapsedS, setElapsedS] = useState(0);
  const [started, setStarted] = useState(false);
  const [awaitingTap, setAwaitingTap] = useState(false);
  const completedRef = useRef(false);
  const startRef = useRef(null);
  const rafRef = useRef(null);
  const autoplayAttemptedRef = useRef(false);

  const reducedMotion = useMemo(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    []
  );

  // Track orientation changes
  useEffect(() => {
    const onResize = () => setIsWide(window.innerWidth >= window.innerHeight);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const bgUrl = isWide ? "/assets/intro/landscape.jpg" : "/assets/intro/portrait.png";
  const slots = isWide ? LANDSCAPE_SLOTS : PORTRAIT_SLOTS;

  // Preload all required images before starting timeline
  useEffect(() => {
    let cancelled = false;
    const urls = [bgUrl, "/assets/intro/logo.png", ...PIC_URLS];
    let loaded = 0;

    Promise.all(
      urls.map((u) =>
        preloadImage(u).then(() => {
          loaded += 1;
          if (!cancelled) {
            setProgress(Math.round((loaded / urls.length) * 100));
          }
        })
      )
    ).then(() => {
      if (!cancelled) {
        setReady(true);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [bgUrl]);

  // Support optional URL test param (?introAt=3.0) to freeze at a specific second for debugging/review
  const freezeAt = useMemo(() => {
    const val = new URLSearchParams(window.location.search).get("introAt");
    if (val === null) return null;
    const n = Number(val);
    return Number.isFinite(n) && n >= 0 && n <= 6 ? n : null;
  }, []);

  // Once images are preloaded, try to start audio and animation together.
  // If the browser blocks autoplay, hold on a still first frame with "Tap to begin".
  useEffect(() => {
    if (!ready) return;

    if (freezeAt !== null) {
      setElapsedS(freezeAt);
      setStarted(true);
      setAwaitingTap(false);
      return;
    }

    if (reducedMotion) {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
      return;
    }

    if (autoplayAttemptedRef.current) return;
    autoplayAttemptedRef.current = true;

    let cancelled = false;
    Promise.resolve(onStartAudio ? onStartAudio() : true).then((played) => {
      if (cancelled || completedRef.current) return;
      if (played) {
        setAwaitingTap(false);
        setStarted(true);
      } else {
        setAwaitingTap(true);
        setStarted(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [ready, freezeAt, reducedMotion, onComplete, onStartAudio]);

  // Run the 6-second animation clock once started
  useEffect(() => {
    if (!started || freezeAt !== null || reducedMotion) return;

    startRef.current = performance.now();
    const tick = (now) => {
      const ms = now - startRef.current;
      const s = Math.min(ms / 1000, TOTAL_MS / 1000);
      setElapsedS(s);
      if (ms < TOTAL_MS) {
        rafRef.current = requestAnimationFrame(tick);
      } else if (!completedRef.current) {
        completedRef.current = true;
        onComplete();
      }
    };
    rafRef.current = requestAnimationFrame(tick);

    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [started, freezeAt, reducedMotion, onComplete]);

  const handleTapToBegin = () => {
    if (started || completedRef.current) return;
    if (onStartAudio) {
      // Trigger audio synchronously inside the click gesture
      Promise.resolve(onStartAudio()).catch(() => {});
    }
    setAwaitingTap(false);
    setStarted(true);
  };

  // Timeline progress calculations
  const logoIn = easeOutCubic(elapsedS / LOGO_IN_END_S);
  const rushT = easeInCubic((elapsedS - RUSH_START_S) / (TOTAL_MS / 1000 - RUSH_START_S));
  const bgSlowZoom = 1 + 0.08 * clamp01(elapsedS / RUSH_START_S);
  const bgScale = bgSlowZoom + rushT * 1.9;
  const bgBlurPx = rushT * 12;
  const bgBright = 0.72 + rushT * 0.35;

  const logoOpacity = awaitingTap
    ? 1
    : elapsedS < RUSH_START_S
      ? logoIn
      : Math.max(0, 1 - easeInCubic((elapsedS - RUSH_START_S) / 0.45));
  const logoScale = awaitingTap ? 1 : 0.94 + 0.06 * logoIn + rushT * 0.32;
  const logoBlurPx = rushT * 6;

  // Golden shine sweep (4.5s - 5.2s)
  const shineActive = elapsedS >= SHINE_START_S && elapsedS <= SHINE_END_S;
  const shineP = clamp01((elapsedS - SHINE_START_S) / (SHINE_END_S - SHINE_START_S));
  const shinePosPct = -45 + easeInOutQuad(shineP) * 190;

  // Center-opening iris reveal of the chat screen during 5.4s - 6.0s
  const irisT = easeInOutQuad((elapsedS - 5.38) / 0.62);
  const irisRadiusPct = irisT * 135;
  const overlayMaskStyle =
    elapsedS >= 5.38
      ? {
          WebkitMaskImage: `radial-gradient(circle at 50% 50%, transparent ${irisRadiusPct}%, black ${irisRadiusPct + 14}%)`,
          maskImage: `radial-gradient(circle at 50% 50%, transparent ${irisRadiusPct}%, black ${irisRadiusPct + 14}%)`
        }
      : undefined;

  return (
    <div
      className="fixed inset-0 z-[100] overflow-hidden bg-[#120b06] select-none"
      style={overlayMaskStyle}
    >
      {/* Preload indicator before t=0 */}
      {!ready && (
        <div className="absolute inset-0 z-50 flex flex-col items-center justify-center gap-4 bg-[#120b06] text-[#f3dfb6]">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-[#e9c46a]/30 border-t-[#e9c46a]" />
          <div className="font-heading text-lg tracking-wide text-[#e9c46a]">
            Preparing Gita Sarathi... {progress}%
          </div>
        </div>
      )}

      {/* Animated scene container */}
      {ready && (
        <>
          {/* Background image (landscape on wide, portrait on tall) with slow zoom -> camera rush */}
          <img
            src={bgUrl}
            alt=""
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover will-change-transform"
            style={{
              objectPosition: isWide ? "center 22%" : "center 48%",
              transform: `scale(${bgScale.toFixed(4)})`,
              filter: `brightness(${bgBright.toFixed(3)}) blur(${bgBlurPx.toFixed(2)}px)`
            }}
          />

          {/* Soft cinematic vignette to keep focus luminous & readable */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse 70% 65% at 50% 45%, rgba(0,0,0,0.06) 0%, rgba(10,6,3,0.48) 100%)"
            }}
          />

          {/* 22-photo collage popping in from 0.5s to 4.5s with quick white flash */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 overflow-hidden will-change-transform"
            style={{
              transform: `scale(${(1 + rushT * 1.45).toFixed(4)})`,
              filter: rushT > 0 ? `blur(${(rushT * 9).toFixed(2)}px)` : undefined
            }}
          >
            {PIC_URLS.map((url, i) => {
              const appearAt = PIC_TIMES[i];
              if (elapsedS < appearAt) return null;
              const age = elapsedS - appearAt;
              const popT = easeOutCubic(age / 0.22);
              // Quick crisp white flash on entry (~0.05s solid, fades to 0 by ~0.24s)
              const flashOpacity = age < 0.05 ? 1 : Math.max(0, 1 - (age - 0.05) / 0.19);
              const slot = slots[i];
              return (
                <div
                  key={url}
                  className="absolute overflow-hidden rounded-sm border border-[#fff6df]/65 bg-[#1a1109] shadow-[0_8px_28px_rgba(0,0,0,0.68)] will-change-transform"
                  style={{
                    left: `${slot.x}%`,
                    top: `${slot.y}%`,
                    width: `${slot.w}%`,
                    height: `${slot.h}%`,
                    transform: `translate(-50%, -50%) rotate(${slot.r}deg) scale(${(
                      0.82 +
                      0.18 * popT
                    ).toFixed(3)})`,
                    opacity: Math.max(0, 1 - rushT * 0.65)
                  }}
                >
                  <img
                    src={url}
                    alt=""
                    className="h-full w-full object-cover object-top"
                  />
                  {flashOpacity > 0.01 && (
                    <div
                      className="pointer-events-none absolute inset-0 bg-[#fffdf5]"
                      style={{ opacity: flashOpacity }}
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Center-hero Logo (logo.png untouched, soft dark glow behind it, masked gold shine sweep) */}
          <div
            className="pointer-events-none absolute z-30 flex items-center justify-center will-change-transform"
            style={{
              left: "50%",
              top: isWide ? "56%" : "25%",
              width: isWide ? "min(45vw, 760px)" : "85vw",
              transform: `translate(-50%, -50%) scale(${logoScale.toFixed(4)})`,
              opacity: logoOpacity,
              filter: logoBlurPx > 0.1 ? `blur(${logoBlurPx.toFixed(2)}px)` : undefined
            }}
          >
            {/* Soft dark glow behind logo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-x-[14%] -inset-y-[26%] rounded-full"
              style={{
                background:
                  "radial-gradient(ellipse 68% 62% at 50% 50%, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0.34) 48%, rgba(0,0,0,0) 78%)"
              }}
            />

            <div className="relative w-full">
              <img
                src="/assets/intro/logo.png"
                alt="Srila Prabhupada's Gita Sarathi — All Glories to Sri Sri Radha Krishna Chandra"
                className="block w-full h-auto"
                style={{
                  filter:
                    "drop-shadow(0 6px 24px rgba(0,0,0,0.88)) drop-shadow(0 0 12px rgba(0,0,0,0.65))"
                }}
              />

              {/* Masked golden shine sweep strictly over the logo pixels (4.5s - 5.2s) */}
              {shineActive && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0"
                  style={{
                    WebkitMaskImage: "url('/assets/intro/logo.png')",
                    WebkitMaskSize: "contain",
                    WebkitMaskRepeat: "no-repeat",
                    WebkitMaskPosition: "center",
                    maskImage: "url('/assets/intro/logo.png')",
                    maskSize: "contain",
                    maskRepeat: "no-repeat",
                    maskPosition: "center",
                    background: `linear-gradient(112deg, transparent ${shinePosPct - 24}%, rgba(255,244,186,0.92) ${shinePosPct - 4}%, rgba(255,214,88,0.98) ${shinePosPct}%, rgba(255,244,186,0.88) ${shinePosPct + 5}%, transparent ${shinePosPct + 24}%)`,
                    mixBlendMode: "screen"
                  }}
                />
              )}
            </div>
          </div>

          {/* Subtle golden burst flash as rush reaches peak */}
          {rushT > 0.25 && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-40 bg-[#fff5d6]"
              style={{
                opacity: Math.max(0, Math.min(0.42, (rushT - 0.25) * 0.65 * (1 - irisT)))
              }}
            />
          )}
        </>
      )}

      {/* Still first frame "Tap to begin" button when browser blocks autoplay */}
      {ready && awaitingTap && (
        <div className="fixed inset-x-0 bottom-10 z-[115] flex justify-center sm:bottom-12">
          <button
            type="button"
            onClick={handleTapToBegin}
            className="rounded-full border-2 border-[#e9c46a] bg-[#120b06]/85 px-8 py-3 font-heading text-lg font-bold tracking-wide text-[#faf0da] shadow-[0_12px_36px_rgba(0,0,0,0.75)] backdrop-blur-md transition hover:scale-105 hover:bg-[#1f130a]"
          >
            Tap to begin
          </button>
        </div>
      )}
    </div>
  );
}
