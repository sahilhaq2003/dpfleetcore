import { useEffect, type RefObject } from 'react';
import { useIsMobileLayout } from './useMobileGestures.ts';

/**
 * Phones only: lets every data table inside `root` be shown as a stack of labelled cards
 * (see `table[data-stack]` in index.css). Each cell gets `data-label` = its column header;
 * the table gets `data-stack`. Desktop is never touched (the hook does nothing there and the
 * CSS only applies below the lg breakpoint).
 *
 * Opt out: put `dp-no-stack` on a table (or any ancestor) — e.g. the billing spreadsheet.
 */
export function useStackedTables(root: RefObject<HTMLElement | null>) {
  const mobile = useIsMobileLayout();
  useEffect(() => {
    const el = root.current;
    if (!mobile || !el) return;

    const label = () => {
      for (const table of el.querySelectorAll('table')) {
        if (table.closest('.dp-no-stack')) continue;
        const headRow = table.tHead?.rows[table.tHead.rows.length - 1];
        if (!headRow) continue;
        // Header text per column index (colspans expanded).
        const heads: string[] = [];
        for (const th of Array.from(headRow.cells)) {
          const text = (th.textContent ?? '').replace(/\s+/g, ' ').trim();
          for (let i = 0; i < (th.colSpan || 1); i++) heads.push(text);
        }
        if (heads.length < 2) continue;
        for (const body of Array.from(table.tBodies)) {
          for (const row of Array.from(body.rows)) {
            let col = 0;
            for (const cell of Array.from(row.cells)) {
              const span = cell.colSpan || 1;
              if (span === 1) {
                const h = heads[col] ?? '';
                if (h && cell.getAttribute('data-label') !== h) cell.setAttribute('data-label', h);
                if (!h && cell.hasAttribute('data-label')) cell.removeAttribute('data-label');
              }
              col += span;
            }
          }
        }
        if (!table.hasAttribute('data-stack')) table.setAttribute('data-stack', '');
      }
    };

    let frame = 0;
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(label); };
    label();
    const observer = new MutationObserver(schedule);
    observer.observe(el, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      // Leaving the phone layout: restore plain tables.
      for (const table of el.querySelectorAll('table[data-stack]')) table.removeAttribute('data-stack');
    };
  }, [mobile, root]);
}
