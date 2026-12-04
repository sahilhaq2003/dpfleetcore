import { useEffect, useMemo, useRef, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Check, ChevronDown, Eye, EyeOff, FileText, Loader2, Plus, Search, Trash2, Upload, X } from 'lucide-react';

export const fieldInput =
  'w-full rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 px-3 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)] transition';

export const fieldSelect =
  'w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)] transition cursor-pointer';

export const fieldLabel = 'block mb-1 text-[11px] font-semibold text-[var(--text-muted)]';

export const primaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 px-3.5 py-2 text-xs font-semibold text-white shadow-xs disabled:opacity-50 cursor-pointer';

export const secondaryBtn =
  'inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] hover:bg-[#F8FAFC] hover:border-[#2563EB]/40 hover:-translate-y-0.5 hover:shadow-xs active:translate-y-0 px-3 py-2 text-xs font-medium text-[var(--text)] cursor-pointer';

/** Password field with an eye button to show / hide what was typed. */
export function PasswordInput({
  value,
  onChange,
  className = fieldInput,
  isFr = false,
  ...rest
}: {
  value: string;
  onChange: (value: string) => void;
  className?: string;
  isFr?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'className'>) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        {...rest}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${className} pr-10`}
        autoCapitalize="off"
        autoCorrect="off"
        spellCheck={false}
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        aria-label={show ? (isFr ? 'Masquer le mot de passe' : 'Hide password') : (isFr ? 'Afficher le mot de passe' : 'Show password')}
        aria-pressed={show}
        title={show ? (isFr ? 'Masquer' : 'Hide') : (isFr ? 'Afficher' : 'Show')}
        className="absolute right-1.5 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-md text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer"
      >
        {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actionLabel,
  formOpen,
  onToggleForm,
  extraActions,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  formOpen?: boolean;
  onToggleForm?: () => void;
  extraActions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight text-[var(--text)]">{title}</h1>
        {subtitle && <p className="text-xs text-[var(--text-muted)] mt-0.5">{subtitle}</p>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {extraActions}
        {actionLabel && onToggleForm && (
          <button type="button" onClick={onToggleForm} className={primaryBtn}>
            {formOpen ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            <span>{actionLabel}</span>
            <ChevronDown className={`h-3.5 w-3.5 transition-transform ${formOpen ? 'rotate-180' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
}

export function CollapsibleFormPanel({
  open,
  title,
  subtitle,
  onClose,
  children,
  focusKey,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: ReactNode;
  /** Changes when a different row is opened for editing (e.g. the truck id) → scroll to the form again. */
  focusKey?: string | null;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  // Opening the form (Add or a row’s Edit button far down the list) brings it into view and focuses it.
  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => {
      const el = panelRef.current;
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      el.querySelector<HTMLElement>('input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])')?.focus({ preventScroll: true });
    }, 60);
    return () => window.clearTimeout(t);
  }, [open, focusKey]);
  return (
    <AnimatePresence initial={false}>
      {open && (
        <motion.div
          ref={panelRef}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.15, ease: 'easeOut' }}
          className="scroll-mt-24 rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-md overflow-hidden"
        >
          <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-[var(--border)] bg-[var(--bg)]/50 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--text)]">{title}</h2>
              {subtitle && <p className="text-[11px] text-[var(--text-muted)]">{subtitle}</p>}
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-[var(--text-muted)] hover:bg-[var(--bg)] cursor-pointer"
              aria-label="Close form"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="p-4 sm:p-5">{children}</div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/**
 * Soft, professional card accents shared across pages: a light wash of the colour, a matching
 * border, a thin top bar and a tinted icon badge. Works in light and dark mode.
 */
export type CardAccent = 'blue' | 'teal' | 'indigo' | 'orange' | 'emerald' | 'violet' | 'rose' | 'amber' | 'sky' | 'slate';
export const CARD_ACCENT: Record<CardAccent, { card: string; bar: string; icon: string; hex: string }> = {
  blue: { hex: '#2563EB', card: 'bg-gradient-to-br from-[#2563EB]/[0.07] to-[var(--surface)] border-[#2563EB]/20 dark:from-[#2563EB]/[0.14]', bar: 'bg-[#2563EB]', icon: 'bg-[#2563EB]/10 text-[#2563EB] dark:text-[#7aa7ff]' },
  teal: { hex: '#0d9488', card: 'bg-gradient-to-br from-[#0d9488]/[0.07] to-[var(--surface)] border-[#0d9488]/20 dark:from-[#0d9488]/[0.14]', bar: 'bg-[#0d9488]', icon: 'bg-[#0d9488]/10 text-[#0f766e] dark:text-[#5eead4]' },
  indigo: { hex: '#4f46e5', card: 'bg-gradient-to-br from-[#4f46e5]/[0.07] to-[var(--surface)] border-[#4f46e5]/20 dark:from-[#4f46e5]/[0.14]', bar: 'bg-[#4f46e5]', icon: 'bg-[#4f46e5]/10 text-[#4338ca] dark:text-[#a5b4fc]' },
  orange: { hex: '#ea580c', card: 'bg-gradient-to-br from-[#ea580c]/[0.06] to-[var(--surface)] border-[#ea580c]/20 dark:from-[#ea580c]/[0.13]', bar: 'bg-[#ea580c]', icon: 'bg-[#ea580c]/10 text-[#c2410c] dark:text-[#fdba74]' },
  emerald: { hex: '#059669', card: 'bg-gradient-to-br from-[#059669]/[0.07] to-[var(--surface)] border-[#059669]/20 dark:from-[#059669]/[0.14]', bar: 'bg-[#059669]', icon: 'bg-[#059669]/10 text-[#047857] dark:text-[#6ee7b7]' },
  violet: { hex: '#7c3aed', card: 'bg-gradient-to-br from-[#7c3aed]/[0.07] to-[var(--surface)] border-[#7c3aed]/20 dark:from-[#7c3aed]/[0.14]', bar: 'bg-[#7c3aed]', icon: 'bg-[#7c3aed]/10 text-[#6d28d9] dark:text-[#c4b5fd]' },
  rose: { hex: '#e11d48', card: 'bg-gradient-to-br from-[#e11d48]/[0.06] to-[var(--surface)] border-[#e11d48]/20 dark:from-[#e11d48]/[0.13]', bar: 'bg-[#e11d48]', icon: 'bg-[#e11d48]/10 text-[#be123c] dark:text-[#fda4af]' },
  amber: { hex: '#d97706', card: 'bg-gradient-to-br from-[#d97706]/[0.07] to-[var(--surface)] border-[#d97706]/20 dark:from-[#d97706]/[0.13]', bar: 'bg-[#d97706]', icon: 'bg-[#d97706]/10 text-[#b45309] dark:text-[#fcd34d]' },
  sky: { hex: '#0284c7', card: 'bg-gradient-to-br from-[#0284c7]/[0.07] to-[var(--surface)] border-[#0284c7]/20 dark:from-[#0284c7]/[0.14]', bar: 'bg-[#0284c7]', icon: 'bg-[#0284c7]/10 text-[#0369a1] dark:text-[#7dd3fc]' },
  slate: { hex: '#64748b', card: 'bg-gradient-to-br from-[#64748b]/[0.07] to-[var(--surface)] border-[#64748b]/20 dark:from-[#64748b]/[0.14]', bar: 'bg-[#64748b]', icon: 'bg-[#64748b]/10 text-[#475569] dark:text-[#cbd5e1]' },
};
/** Default order when a strip of cards doesn't pick its own colours. */
export const ACCENT_CYCLE: CardAccent[] = ['blue', 'teal', 'indigo', 'amber', 'violet', 'emerald', 'rose', 'sky'];

export function KpiStrip({ items }: { items: Array<{ label: string; value: string | number; hint?: string; accent?: CardAccent; icon?: ReactNode }> }) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {items.map((item, i) => {
        const c = CARD_ACCENT[item.accent ?? ACCENT_CYCLE[i % ACCENT_CYCLE.length]!];
        return (
        <div key={item.label} className={`relative overflow-hidden rounded-2xl border ${c.card} px-4 py-3.5 shadow-2xs hover:shadow-md transition-shadow`}>
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{item.label}</div>
            {item.icon && <span className={`h-7 w-7 shrink-0 rounded-lg flex items-center justify-center ${c.icon}`}>{item.icon}</span>}
          </div>
          <div className="text-xl font-extrabold font-mono mt-1 text-[var(--text)]">{item.value}</div>
          {item.hint && <div className="text-[11px] text-[var(--text-muted)] mt-0.5">{item.hint}</div>}
        </div>
        );
      })}
    </div>
  );
}

export function SearchFilterBar({
  query,
  onQueryChange,
  placeholder = 'Search…',
  category,
  onCategoryChange,
  categories,
  countLabel,
  extra,
}: {
  query: string;
  onQueryChange: (v: string) => void;
  placeholder?: string;
  category: string;
  onCategoryChange: (v: string) => void;
  categories: Array<{ value: string; label: string }>;
  countLabel?: string;
  extra?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 flex flex-wrap items-center gap-2.5 text-xs shadow-2xs">
      <div className="relative flex-1 min-w-[200px]">
        <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={placeholder}
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)]/50 pl-8 pr-8 py-2 text-xs text-[var(--text)] placeholder:text-[var(--text-muted)] focus:bg-[var(--surface)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)] transition"
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            aria-label="Clear search"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-0.5 rounded text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <select
        value={category}
        onChange={(e) => onCategoryChange(e.target.value)}
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)] cursor-pointer min-w-[150px]"
      >
        {categories.map((c) => (
          <option key={c.value || '__all__'} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      {extra}
      {countLabel && <span className="text-[var(--text-muted)] ml-auto whitespace-nowrap">{countLabel}</span>}
    </div>
  );
}

export function DataLoadingCard({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-12 flex flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)] shadow-2xs">
      <Loader2 className="h-6 w-6 animate-spin text-[#2563EB]" />
      <span>{label}</span>
    </div>
  );
}

export function ConfirmDeleteModal({
  open,
  title,
  message,
  confirmLabel = 'Yes, Delete',
  cancelLabel = 'Cancel',
  busy = false,
  onCancel,
  onConfirm,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
      onClick={() => !busy && onCancel()}
    >
      <div
        className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 flex items-start gap-3.5">
          <div className="h-10 w-10 rounded-xl bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400 flex items-center justify-center shrink-0">
            <AlertTriangle className="h-5 w-5" />
          </div>
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-bold text-[var(--text)]">{title}</h3>
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="px-5 py-3.5 bg-[var(--bg)]/60 border-t border-[var(--border)] flex justify-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={`${secondaryBtn} disabled:opacity-50`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-red-600 hover:bg-red-700 px-3.5 py-2 text-xs font-semibold text-white shadow-xs disabled:opacity-50 cursor-pointer"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            <span>{confirmLabel}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export interface SearchableOption {
  value: string;
  label: string;
  sublabel?: string;
  badge?: string;
  badgeTone?: 'green' | 'blue' | 'amber' | 'red' | 'slate';
  searchText?: string;
}

const BADGE_TONE_CLASS: Record<NonNullable<SearchableOption['badgeTone']>, string> = {
  green: 'bg-emerald-100 text-emerald-700',
  blue: 'bg-blue-100 text-blue-700',
  amber: 'bg-amber-100 text-amber-800',
  red: 'bg-red-100 text-red-700',
  slate: 'bg-slate-100 text-slate-600',
};

export function SearchableSelect({
  value,
  onChange,
  options,
  placeholder = '— None —',
  searchPlaceholder = 'Search...',
  emptyLabel = 'No matches found',
  allowClear = true,
  onCreateOption,
  createLabel = (value) => `Create “${value}”`,
}: {
  value: string;
  onChange: (value: string) => void;
  options: SearchableOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  emptyLabel?: string;
  allowClear?: boolean;
  onCreateOption?: (value: string) => void;
  createLabel?: (value: string) => string;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [menuStyle, setMenuStyle] = useState<{ left: number; width: number; top?: number; bottom?: number }>({ left: 0, width: 220, top: 0 });

  const selected = useMemo(() => options.find((o) => o.value === value) ?? null, [options, value]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o) => {
      const hay = `${o.label} ${o.sublabel ?? ''} ${o.badge ?? ''} ${o.searchText ?? ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [options, query]);

  const createValue = query.trim();
  const canCreate = Boolean(
    onCreateOption && createValue && !options.some((o) =>
      o.value.toLocaleLowerCase() === createValue.toLocaleLowerCase() ||
      o.label.toLocaleLowerCase() === createValue.toLocaleLowerCase(),
    ),
  );

  useEffect(() => {
    if (!open) return;
    const positionMenu = () => {
      const rect = rootRef.current?.getBoundingClientRect();
      if (!rect) return;
      const width = Math.min(Math.max(rect.width, 220), window.innerWidth - 16);
      const left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8));
      const roomBelow = window.innerHeight - rect.bottom;
      const roomAbove = rect.top;
      setMenuStyle(roomBelow >= 300 || roomBelow >= roomAbove
        ? { left, width, top: rect.bottom + 6 }
        : { left, width, bottom: window.innerHeight - rect.top + 6 });
    };
    positionMenu();
    const timer = setTimeout(() => inputRef.current?.focus({ preventScroll: true }), 20);
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (rootRef.current && !rootRef.current.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', positionMenu);
    window.addEventListener('scroll', positionMenu, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', positionMenu);
      window.removeEventListener('scroll', positionMenu, true);
    };
  }, [open]);

  function selectValue(next: string) {
    onChange(next);
    setOpen(false);
    setQuery('');
  }

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        data-select-trigger=""
        onClick={() => setOpen((o) => !o)}
        className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)] text-left text-xs text-[var(--text)] hover:border-[#2563EB]/60 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 transition cursor-pointer"
      >
        <span className={`truncate ${selected ? 'font-medium text-[var(--text)]' : 'text-[var(--text-muted)]'}`}>
          {selected ? (
            <span className="inline-flex items-center gap-1.5">
              <span>{selected.label}</span>
              {selected.sublabel && <span className="text-[10px] text-[var(--text-muted)]">({selected.sublabel})</span>}
              {selected.badge && (
                <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${BADGE_TONE_CLASS[selected.badgeTone ?? 'slate']}`}>
                  {selected.badge}
                </span>
              )}
            </span>
          ) : (
            placeholder
          )}
        </span>
        <span className="inline-flex items-center gap-1 shrink-0">
          {allowClear && selected && (
            <span
              role="button"
              tabIndex={-1}
              onClick={(e) => {
                e.stopPropagation();
                selectValue('');
              }}
              className="p-0.5 rounded hover:bg-[var(--bg)] text-[var(--text-muted)]"
              title="Clear"
            >
              <X className="h-3 w-3" />
            </span>
          )}
          <ChevronDown className={`h-3.5 w-3.5 text-[var(--text-muted)] transition-transform ${open ? 'rotate-180' : ''}`} />
        </span>
      </button>

      {open && createPortal(
        <div
          ref={menuRef}
          style={menuStyle}
          className="fixed z-[100] rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xl overflow-hidden"
        >
          <div className="p-2 border-b border-[var(--border)] bg-[var(--bg)]/40">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={searchPlaceholder}
                className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none focus:border-[#2563EB]"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>

          <div className="max-h-56 overflow-y-auto py-1">
            {allowClear && !query.trim() && (
              <button
                type="button"
                onClick={() => selectValue('')}
                className={`w-full flex items-center justify-between px-3 py-1.5 text-xs text-left hover:bg-[var(--bg)] cursor-pointer ${
                  !value ? 'bg-blue-50/70 font-semibold text-[#2563EB]' : 'text-[var(--text-muted)]'
                }`}
              >
                <span>{placeholder}</span>
                {!value && <Check className="h-3.5 w-3.5 text-[#2563EB]" />}
              </button>
            )}

            {filtered.length === 0 ? (
              !canCreate && <div className="px-3 py-3 text-center text-[11px] text-[var(--text-muted)]">{emptyLabel}</div>
            ) : (
              filtered.map((opt) => {
                const isActive = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => selectValue(opt.value)}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 text-xs text-left hover:bg-[var(--bg)] cursor-pointer ${
                      isActive ? 'bg-blue-50/70 font-semibold text-[#2563EB]' : 'text-[var(--text)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="truncate">{opt.label}</div>
                      {opt.sublabel && <div className="text-[10px] text-[var(--text-muted)] truncate">{opt.sublabel}</div>}
                    </div>
                    <div className="inline-flex items-center gap-1.5 shrink-0">
                      {opt.badge && (
                        <span className={`px-1.5 py-0.5 rounded-full text-[9px] font-semibold ${BADGE_TONE_CLASS[opt.badgeTone ?? 'slate']}`}>
                          {opt.badge}
                        </span>
                      )}
                      {isActive && <Check className="h-3.5 w-3.5 text-[#2563EB]" />}
                    </div>
                  </button>
                );
              })
            )}
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  onCreateOption?.(createValue);
                  setOpen(false);
                  setQuery('');
                }}
                className="w-full flex items-center gap-2 border-t border-[var(--border)] px-3 py-2 text-xs text-left font-semibold text-[#2563EB] hover:bg-blue-50/70 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{createLabel(createValue)}</span>
              </button>
            )}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

export function FileUploadPicker({
  file,
  onChange,
  accept = 'image/*,application/pdf',
  required = false,
  placeholder = 'Upload Image or PDF',
  hint = 'PNG, JPG, PDF · max 12 MB',
}: {
  file: File | null;
  onChange: (file: File | null) => void;
  accept?: string;
  required?: boolean;
  placeholder?: string;
  hint?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  const fmtSize = (bytes: number) =>
    bytes >= 1024 * 1024 ? `${(bytes / (1024 * 1024)).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

  return (
    <div className="relative">
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        required={required && !file}
        className="sr-only"
        onChange={(e) => onChange(e.target.files?.[0] ?? null)}
      />
      {file ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[#2563EB]/40 bg-blue-50/60 px-3 py-2 text-xs">
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex items-center gap-2 min-w-0 text-left cursor-pointer"
          >
            <span className="h-6 w-6 rounded-lg bg-[#2563EB] text-white flex items-center justify-center shrink-0">
              <FileText className="h-3.5 w-3.5" />
            </span>
            <span className="min-w-0">
              <span className="block font-semibold text-[var(--text)] truncate max-w-[160px]">{file.name}</span>
              <span className="block text-[10px] text-[var(--text-muted)]">{fmtSize(file.size)}</span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => {
              onChange(null);
              if (inputRef.current) inputRef.current.value = '';
            }}
            className="p-1 rounded-lg text-[var(--text-muted)] hover:bg-white hover:text-red-600 cursor-pointer shrink-0"
            title="Remove file"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full flex items-center gap-2.5 rounded-xl border border-dashed border-slate-300 bg-[var(--bg)]/50 hover:bg-blue-50/40 hover:border-[#2563EB] px-3 py-2 text-left transition cursor-pointer group"
        >
          <span className="h-7 w-7 rounded-lg bg-slate-100 group-hover:bg-[#2563EB] text-slate-600 group-hover:text-white flex items-center justify-center shrink-0 transition">
            <Upload className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0">
            <span className="block text-xs font-semibold text-[var(--text)] truncate">{placeholder}</span>
            <span className="block text-[10px] text-[var(--text-muted)] truncate">{hint}</span>
          </span>
        </button>
      )}
    </div>
  );
}
