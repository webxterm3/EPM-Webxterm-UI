'use client';

import { useEffect, useRef, useState } from 'react';

/**
 * Counts from zero up to a value when it first appears.
 *
 * Two things it deliberately does not do:
 *
 *   - It never animates a value somebody is reading. Once a number has
 *     settled, a later change snaps to the new figure rather than rolling to
 *     it: a dashboard that refreshes every thirty seconds would otherwise
 *     have its figures in motion whenever anybody looked at them, and a
 *     moving number is one you cannot read.
 *
 *   - It respects prefers-reduced-motion by returning the value immediately.
 *     The animation carries no information, so there is nothing lost in
 *     skipping it, and motion is a real accessibility problem rather than a
 *     taste.
 */
export function useCountUp(value: number | null, durationMs = 700): number | null {
  const [shown, setShown] = useState<number | null>(value === null ? null : 0);
  const hasRun = useRef(false);

  useEffect(() => {
    if (value === null) {
      setShown(null);
      return;
    }

    const reduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (reduced || hasRun.current || value === 0) {
      hasRun.current = true;
      setShown(value);
      return;
    }

    hasRun.current = true;
    const start = performance.now();
    let frame = 0;

    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      // Ease-out: fast at the start, settling at the end, so the figure is
      // readable for most of the time it is on screen.
      const eased = 1 - Math.pow(1 - t, 3);
      setShown(Math.round(value * eased));
      if (t < 1) frame = requestAnimationFrame(step);
    };

    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value, durationMs]);

  return shown;
}
