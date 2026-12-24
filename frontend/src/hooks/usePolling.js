import { useEffect, useRef } from "react";

/**
 * Polls `callback` every `intervalMs` while `enabled` is true.
 * Uses a ref for the latest callback to prevent stale closures or duplicate intervals.
 */
export default function usePolling(callback, intervalMs = 4000, enabled = true) {
  const savedCallback = useRef(callback);

  useEffect(() => {
    savedCallback.current = callback;
  }, [callback]);

  useEffect(() => {
    if (!enabled || !intervalMs || intervalMs <= 0) return undefined;
    const id = setInterval(() => {
      savedCallback.current?.();
    }, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs, enabled]);
}
