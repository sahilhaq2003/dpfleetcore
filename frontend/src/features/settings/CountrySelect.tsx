import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { COUNTRY_TIME_ZONES, findCountry } from './countryTimeZones.ts';

function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

/**
 * Searchable country picker covering every ISO country. Type to filter by English name,
 * French name or 2-letter code; ↑/↓ + Enter to choose, Esc to close.
 */
export function CountrySelect({
  value,
  onChange,
  isFr,
  disabled = false,
  required = false,
  className = '',
  buttonClassName = '',
  tone = 'theme',
  id,
}: {
  value: string;
  onChange: (code: string) => void;
  isFr: boolean;
  disabled?: boolean;
  required?: boolean;
  className?: string;
  buttonClassName?: string;
  /** 'theme' follows the app's light/dark theme; 'light' always renders light (public pages). */
  tone?: 'theme' | 'light';
  id?: string;
}) {
  const t = tone === 'light'
    ? { menu: 'border-zinc-200 bg-white text-zinc-900', divider: 'border-zinc-200', active: 'bg-zinc-100' }
    : { menu: 'border-[var(--border)] bg-[var(--surface)] text-[var(--text)]', divider: 'border-[var(--border)]', active: 'bg-[var(--border)]' };
  const autoId = useId();
  const listId = `${id ?? autoId}-list`;
  const rootRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const sorted = useMemo(
    () => [...COUNTRY_TIME_ZONES].sort((a, b) => (isFr ? a.fr : a.en).localeCompare(isFr ? b.fr : b.en, isFr ? 'fr' : 'en')),
    [isFr],
  );
  const filtered = useMemo(() => {
    const q = fold(query.trim());
    if (!q) return sorted;
    const starts: typeof sorted = [];
    const contains: typeof sorted = [];
    for (const c of sorted) {
      const names = [fold(c.en), fold(c.fr)];
      if (c.code.toLowerCase() === q || names.some((n) => n.startsWith(q))) starts.push(c);
      else if (names.some((n) => n.includes(q))) contains.push(c);
    }
    return [...starts, ...contains];
  }, [query, sorted]);

  const selected = findCountry(value);
  const label = selected ? (isFr ? selected.fr : selected.en) : '';

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    const idx = sorted.findIndex((c) => c.code === value);
    setActive(idx >= 0 ? idx : 0);
    requestAnimationFrame(() => searchRef.current?.focus());
  }, [open]);

  useEffect(() => { setActive(0); }, [query]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  function choose(code: string) {
    onChange(code);
    setOpen(false);
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, filtered.length - 1)); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === 'Enter') { e.preventDefault(); const c = filtered[active]; if (c) choose(c.code); }
    else if (e.key === 'Escape') { e.preventDefault(); setOpen(false); }
  }

  return (
    <div ref={rootRef} className={`relative ${className}`}>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        className={`w-full flex items-center justify-between gap-2 text-left ${buttonClassName}`}
      >
        <span className={label ? '' : 'opacity-60'}>{label || (isFr ? 'Choisir un pays' : 'Select a country')}</span>
        <ChevronDown className="h-4 w-4 shrink-0 opacity-60" />
      </button>
      {/* Keeps native form validation working for required pickers. */}
      {required && <input tabIndex={-1} aria-hidden required value={value} onChange={() => {}} className="absolute inset-x-0 bottom-0 h-0 opacity-0 pointer-events-none" />}
      {open && (
        <div className={`absolute z-50 mt-1 w-full min-w-[16rem] rounded-xl border shadow-lg ${t.menu}`}>
          <div className={`flex items-center gap-2 border-b px-3 py-2 ${t.divider}`}>
            <Search className="h-4 w-4 opacity-60" />
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={isFr ? 'Rechercher un pays…' : 'Search countries…'}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={filtered[active] ? `${listId}-${filtered[active]!.code}` : undefined}
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <ul ref={listRef} id={listId} role="listbox" className="max-h-64 overflow-y-auto py-1 text-sm">
            {filtered.length === 0 && (
              <li className="px-3 py-2 text-xs opacity-60">{isFr ? 'Aucun pays trouvé' : 'No country found'}</li>
            )}
            {filtered.map((c, i) => (
              <li
                key={c.code}
                id={`${listId}-${c.code}`}
                data-idx={i}
                role="option"
                aria-selected={c.code === value}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => { e.preventDefault(); choose(c.code); }}
                className={`flex cursor-pointer items-center justify-between px-3 py-1.5 ${i === active ? t.active : ''} ${c.code === value ? 'font-semibold' : ''}`}
              >
                <span>{isFr ? c.fr : c.en}</span>
                <span className="font-mono text-[11px] opacity-50">{c.code}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
