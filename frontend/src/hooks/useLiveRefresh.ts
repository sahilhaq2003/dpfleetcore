import { useEffect, useRef } from 'react';
import { PAGE_REFRESH_EVENT, type PageRefreshDetail } from './pageRefresh.ts';

/**
 * Silently refreshes page data in the background on a fixed interval and
 * whenever the user returns to the tab or regains connectivity — without
 * ever reloading the page or resetting UI state.
 *
 * `refreshButton`: this is the page's main data, so the Refresh button reloads it too
 * (leave false for always-mounted widgets such as the notification bell).
 */
export function useLiveRefresh(
  callback: () => void | Promise<void>,
  intervalMs = 10_000,
  enabled = true,
  refreshButton = false,
) {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!enabled) {
      if (!refreshButton) return;
      // Paused (e.g. a form is open): still answer the Refresh button so the shell does not
      // remount the page and wipe what the user is typing.
      const hold = (event: Event) => {
        (event as CustomEvent<PageRefreshDetail>).detail?.tasks.push(Promise.resolve());
      };
      window.addEventListener(PAGE_REFRESH_EVENT, hold);
      return () => window.removeEventListener(PAGE_REFRESH_EVENT, hold);
    }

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
    const onRefreshButton = (event: Event) => {
      const detail = (event as CustomEvent<PageRefreshDetail>).detail;
      detail?.tasks.push(run());
    };

    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('online', onOnline);
    if (refreshButton) window.addEventListener(PAGE_REFRESH_EVENT, onRefreshButton);

    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', onOnline);
      if (refreshButton) window.removeEventListener(PAGE_REFRESH_EVENT, onRefreshButton);
    };
  }, [intervalMs, enabled, refreshButton]);
}
