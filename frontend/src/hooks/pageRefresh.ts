/**
 * The Refresh button (top bar / driver app) asks the current page to reload its data.
 * Pages that keep live data (useLiveRefresh with `refreshButton`) answer by re-running their load,
 * so filters and scroll stay as they are. If no page answers, the shell remounts the page instead.
 */
export const PAGE_REFRESH_EVENT = 'dpfc:page-refresh';

export interface PageRefreshDetail {
  /** Each answering page adds the promise of its reload here. */
  tasks: Array<Promise<unknown>>;
}

/** Fire the refresh request; `handled` = some page reloaded itself, `done` resolves when they finish. */
export function requestPageRefresh(): { handled: boolean; done: Promise<void> } {
  const detail: PageRefreshDetail = { tasks: [] };
  window.dispatchEvent(new CustomEvent<PageRefreshDetail>(PAGE_REFRESH_EVENT, { detail }));
  return {
    handled: detail.tasks.length > 0,
    done: Promise.allSettled(detail.tasks).then(() => undefined),
  };
}
