import { useEffect, useRef } from 'react';

/**
 * Silently refreshes page data in the background on a fixed interval and
 * whenever the user returns to the tab or regains connectivity — without
 * ever reloading the page or resetting UI state.
 */
export function useLiveRefresh(
  callback: () => void | Promise<void>,
  intervalMs = 10_000,
  enabled = true,
) {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!enabled) return;

    let inFlight = false;
    const run = async () => {
      if (inFlight || document.visibilityState !== 'visible') return;
      inFlight = true;
      try {
        await cbRef.current();
      } catch {
        /* ignore transient background refresh errors */
      } finally {
        inFlight = false;
      }
    };

    const id = window.setInterval(() => {
      void run();
    }, intervalMs);

    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void run();
      }
    };
    const onOnline = () => {
      void run();
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
    };
  }, [intervalMs, enabled]);
}
