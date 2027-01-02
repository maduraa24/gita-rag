import { useEffect, useRef, useState } from "react";

/**
 * Keeps a modal's last value mounted while a smooth exit animation plays,
 * then unmounts cleanly after `durationMs` (instant under reduced motion).
 */
export default function useAnimatedPresence(value, durationMs = 220) {
  const [rendered, setRendered] = useState(value);
  const [isClosing, setIsClosing] = useState(false);
  const timerRef = useRef(null);

  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    if (value) {
      setRendered(value);
      setIsClosing(false);
      return;
    }

    if (rendered) {
      const reduced =
        typeof window !== "undefined" &&
        window.matchMedia &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduced) {
        setRendered(null);
        setIsClosing(false);
        return;
      }
      setIsClosing(true);
      timerRef.current = setTimeout(() => {
        setRendered(null);
        setIsClosing(false);
      }, durationMs);
    }

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, durationMs]);

  return {
    shouldRender: Boolean(rendered),
    isClosing,
    displayValue: rendered
  };
}
