import { useEffect, useRef, useState, type RefObject } from 'react';

/** Phone / tablet layouts only (below the desktop "lg" breakpoint). Desktop never gets these gestures. */
const MOBILE_QUERY = '(max-width: 1023px)';

export function useIsMobileLayout(): boolean {
  const [mobile, setMobile] = useState(() => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches);
  useEffect(() => {
    const mq = window.matchMedia(MOBILE_QUERY);
    const on = () => setMobile(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return mobile;
}

/** The element that scrolls: the given container, or the page itself. */
function scroller(ref?: RefObject<HTMLElement | null>): HTMLElement | null {
  return ref?.current ?? (document.scrollingElement as HTMLElement | null);
}

/** Tiny tap vibration on Android (ignored where unsupported). */
export function haptic(ms = 8) {
  try { navigator.vibrate?.(ms); } catch { /* ignore */ }
}

const TRIGGER = 64;
const MAX_PULL = 96;

/**
 * Pull down from the top of the page to refresh (mobile only).
 * Returns the current pull distance (px) and whether a refresh is running, for the indicator.
 */
export function usePullToRefresh(onRefresh: () => Promise<unknown> | void, ref?: RefObject<HTMLElement | null>) {
  const mobile = useIsMobileLayout();
  const [pull, setPull] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const start = useRef<number | null>(null);
  const pullRef = useRef(0);
  const busy = useRef(false);
  const cb = useRef(onRefresh);
  cb.current = onRefresh;

  useEffect(() => {
    if (!mobile) return;
    const target: HTMLElement | Window = ref?.current ?? window;
    const onStart = (e: TouchEvent) => {
      const el = scroller(ref);
      if (busy.current || !el || el.scrollTop > 0 || e.touches.length !== 1) { start.current = null; return; }
      start.current = e.touches[0]!.clientY;
    };
    const onMove = (e: TouchEvent) => {
      if (start.current === null) return;
      const el = scroller(ref);
      const dy = e.touches[0]!.clientY - start.current;
      if (!el || el.scrollTop > 0 || dy <= 0) { if (pullRef.current) { pullRef.current = 0; setPull(0); } return; }
      // Resistance: the further you pull, the slower it moves.
      const next = Math.min(MAX_PULL, dy * 0.45);
      pullRef.current = next;
      setPull(next);
    };
    const onEnd = async () => {
      if (start.current === null) return;
      start.current = null;
      if (pullRef.current >= TRIGGER && !busy.current) {
        busy.current = true;
        haptic(12);
        setRefreshing(true);
        setPull(TRIGGER);
        try {
          await Promise.all([cb.current(), new Promise((r) => window.setTimeout(r, 650))]);
        } finally {
          busy.current = false;
          setRefreshing(false);
          pullRef.current = 0;
          setPull(0);
        }
      } else {
        pullRef.current = 0;
        setPull(0);
      }
    };
    target.addEventListener('touchstart', onStart as EventListener, { passive: true });
    target.addEventListener('touchmove', onMove as EventListener, { passive: true });
    target.addEventListener('touchend', onEnd as EventListener, { passive: true });
    target.addEventListener('touchcancel', onEnd as EventListener, { passive: true });
    return () => {
      target.removeEventListener('touchstart', onStart as EventListener);
      target.removeEventListener('touchmove', onMove as EventListener);
      target.removeEventListener('touchend', onEnd as EventListener);
      target.removeEventListener('touchcancel', onEnd as EventListener);
    };
  }, [mobile, ref]);

  return { pull, refreshing, ready: pull >= TRIGGER };
}

/**
 * True while a text field is focused on a phone layout — i.e. the on-screen keyboard is open.
 * Fixed bottom bars hide then, so they never sit on top of the field being typed in.
 */
export function useKeyboardOpen(): boolean {
  const mobile = useIsMobileLayout();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!mobile) { setOpen(false); return; }
    const isField = (el: EventTarget | null) => {
      if (!(el instanceof HTMLElement)) return false;
      if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
      if (el.tagName !== 'INPUT') return false;
      const type = (el as HTMLInputElement).type;
      return !['checkbox', 'radio', 'button', 'submit', 'reset', 'file', 'range', 'color'].includes(type);
    };
    let timer = 0;
    const onIn = (e: FocusEvent) => { if (isField(e.target)) { window.clearTimeout(timer); setOpen(true); } };
    // Small delay: moving focus from one field to the next should not flash the bar.
    const onOut = () => { window.clearTimeout(timer); timer = window.setTimeout(() => setOpen(isField(document.activeElement)), 120); };
    document.addEventListener('focusin', onIn);
    document.addEventListener('focusout', onOut);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('focusin', onIn);
      document.removeEventListener('focusout', onOut);
    };
  }, [mobile]);
  return open;
}

/** Hide a bottom bar while scrolling down, show it again when scrolling up or near the top (mobile only). */
export function useHideOnScroll(ref?: RefObject<HTMLElement | null>): boolean {
  const mobile = useIsMobileLayout();
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    if (!mobile) { setHidden(false); return; }
    const target: HTMLElement | Window = ref?.current ?? window;
    let last = scroller(ref)?.scrollTop ?? 0;
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        const el = scroller(ref);
        const y = el?.scrollTop ?? 0;
        const max = el ? el.scrollHeight - el.clientHeight : 0;
        if (y < 60 || y >= max - 4) setHidden(false); // top, or the very end of the page
        else if (y > last + 10) setHidden(true);
        else if (y < last - 10) setHidden(false);
        last = y;
        ticking = false;
      });
    };
    target.addEventListener('scroll', onScroll, { passive: true });
    return () => target.removeEventListener('scroll', onScroll);
  }, [mobile, ref]);
  return hidden;
}
