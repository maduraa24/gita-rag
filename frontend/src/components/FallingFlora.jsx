import React from "react";
import { motion, useReducedMotion } from "framer-motion";

// Only 4 small, slow petals strictly in the far outer edges of the main painting area — never over sidebar, chat text, or Krishna
const EDGE_PETALS = [
  { side: "left", offset: "10px", size: 17, duration: 26, delay: -4, sway: 5, rotate: [-12, 16], opacity: 0.42 },
  { side: "left", offset: "22px", size: 14, duration: 31, delay: -15, sway: -4, rotate: [14, -18], opacity: 0.34 },
  { side: "right", offset: "10px", size: 16, duration: 28, delay: -9, sway: -5, rotate: [10, -14], opacity: 0.4 },
  { side: "right", offset: "24px", size: 13, duration: 34, delay: -20, sway: 4, rotate: [-16, 12], opacity: 0.3 }
];

export default function FallingFlora({ active = false, zIndexClass = "z-[5]" }) {
  const prefersReducedMotion = useReducedMotion();

  if (!active || prefersReducedMotion) return null;

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 hidden ${zIndexClass} overflow-hidden lg:block`}
    >
      {EDGE_PETALS.map((petal, idx) => {
        const posStyle =
          petal.side === "left"
            ? { left: petal.offset }
            : { right: petal.offset };

        return (
          <motion.img
            key={idx}
            src="/assets/champak.png"
            alt=""
            className="pointer-events-none absolute top-0 select-none will-change-transform"
            style={{
              ...posStyle,
              width: `${petal.size}px`,
              opacity: petal.opacity
            }}
            initial={{ y: "-8vh", x: 0, rotate: petal.rotate[0] }}
            animate={{
              y: "108vh",
              x: [0, petal.sway, -petal.sway * 0.6, 0],
              rotate: [petal.rotate[0], petal.rotate[1], petal.rotate[0]]
            }}
            transition={{
              y: {
                duration: petal.duration,
                delay: petal.delay,
                repeat: Infinity,
                ease: "linear"
              },
              x: {
                duration: petal.duration * 0.75,
                delay: petal.delay,
                repeat: Infinity,
                ease: "easeInOut"
              },
              rotate: {
                duration: petal.duration * 0.85,
                delay: petal.delay,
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
