import React from "react";
import { motion, useReducedMotion } from "framer-motion";

// 6 staggered items (few & slightly transparent) falling in front of content without blocking clicks
const ITEMS = [
  { left: "7%", size: 42, duration: 12.5, delay: -2.0, sway: 20, rotate: [-14, 18], opacity: 0.42, isFeather: true },
  { left: "22%", size: 30, duration: 10.8, delay: -5.4, sway: -18, rotate: [10, -24], opacity: 0.44, isFeather: false },
  { left: "40%", size: 38, duration: 13.8, delay: -8.1, sway: 16, rotate: [-20, 12], opacity: 0.36, isFeather: true },
  { left: "58%", size: 28, duration: 11.2, delay: -3.2, sway: -16, rotate: [18, -16], opacity: 0.42, isFeather: false },
  { left: "76%", size: 40, duration: 13.0, delay: -6.7, sway: 18, rotate: [-10, 22], opacity: 0.38, isFeather: true },
  { left: "91%", size: 31, duration: 10.4, delay: -4.1, sway: -14, rotate: [20, -14], opacity: 0.44, isFeather: false }
];

export default function FallingFlora({ active = false, zIndexClass = "z-40" }) {
  const prefersReducedMotion = useReducedMotion();

  if (!active) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 ${zIndexClass} overflow-hidden`}
    >
      {ITEMS.map((item, idx) => {
        const src = item.isFeather ? "/assets/feather.png" : "/assets/champak.png";

        if (prefersReducedMotion) {
          return (
            <img
              key={idx}
              src={src}
              alt=""
              className="pointer-events-none absolute top-0 select-none"
              style={{
                left: item.left,
                width: `${item.size}px`,
                opacity: item.opacity * 0.85,
                transform: `translate3d(0, ${18 + (idx % 5) * 16}vh, 0) rotate(${item.rotate[0]}deg)`
              }}
            />
          );
        }

        return (
          <motion.img
            key={idx}
            src={src}
            alt=""
            className="pointer-events-none absolute top-0 select-none will-change-transform"
            style={{
              left: item.left,
              width: `${item.size}px`,
              opacity: item.opacity
            }}
            initial={{ y: "-14vh", x: 0, rotate: item.rotate[0] }}
            animate={{
              y: "112vh",
              x: [0, item.sway, -item.sway * 0.7, item.sway * 0.4, 0],
              rotate: [item.rotate[0], item.rotate[1], item.rotate[0]]
            }}
            transition={{
              y: {
                duration: item.duration,
                delay: item.delay,
                repeat: Infinity,
                ease: "linear"
              },
              x: {
                duration: item.duration * 0.7,
                delay: item.delay,
                repeat: Infinity,
                ease: "easeInOut"
              },
              rotate: {
                duration: item.duration * 0.85,
                delay: item.delay,
                repeat: Infinity,
                ease: "easeInOut"
              }
            }}
          />
        );
      })}
    </div>
  );
}
