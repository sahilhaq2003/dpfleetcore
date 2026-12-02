import { useState, type ClipboardEvent } from 'react';
import { ChevronDown, ClipboardPaste, UserPlus, Wand2 } from 'lucide-react';
import { parseDispatchMessage, type Confidence, type ParseResult } from '../../shared/dispatch-message/parse.ts';
import type { Span } from '../../shared/sms/text.ts';
import { tr } from './fill.ts';

interface Props {
  locale: string;
  clients: readonly { id: string; name: string; aliases?: unknown }[];
  text: string;
  onTextChange: (text: string) => void;
  /** Called with the parse result; the form decides what to fill. */
  onParsed: (result: ParseResult, text: string) => void | Promise<void>;
  onCreateClient: (name: string) => void;
  /** Source span of the field the dispatcher is looking at. */
  highlight: Span | null;
}

const todayIso = (): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto' }).format(new Date());

export function PasteMessagePanel({ locale, clients, text, onTextChange, onParsed, onCreateClient, highlight }: Props) {
  const [open, setOpen] = useState(true);
  const [result, setResult] = useState<ParseResult | null>(null);
  const t = (k: string, v?: Record<string, string | number>) => tr(locale, `dispatchMessage.${k}`, v);

  async function run(raw: string) {
    if (!raw.trim()) return;
    const r = parseDispatchMessage(raw, {
      today: todayIso(),
      timezone: 'America/Toronto',
      clients: clients.map((c) => ({ id: c.id, name: c.name, aliases: Array.isArray(c.aliases) ? c.aliases.filter((a): a is string => typeof a === 'string') : [] })),
    });
    setResult(r);
    await onParsed(r, raw);
  }

  function onPaste(e: ClipboardEvent<HTMLTextAreaElement>) {
    const pasted = e.clipboardData.getData('text');
    if (!pasted || text.trim()) return; // only auto-parse a paste into an empty box
    e.preventDefault();
    onTextChange(pasted);
    void run(pasted);
  }

  const filled = result ? Object.values(result.fields).filter((f) => f.value !== null).length : 0;
  const hl = highlight && highlight.end <= text.length ? highlight : null;

  return (
    <div className="sm:col-span-2 rounded-xl border border-dashed border-[var(--border)] bg-[var(--bg)] p-3 space-y-2" data-testid="paste-message-panel">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-2 font-semibold cursor-pointer" aria-expanded={open}>
        <ClipboardPaste className="h-4 w-4" />
        <span className="flex-1 text-left">{t('panelTitle')}</span>
        <ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <>
          <p className="text-[11px] text-[var(--text-muted)]">{t('panelHint')}</p>
          <textarea
            rows={5}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            onPaste={onPaste}
            placeholder={t('placeholder')}
            aria-label={t('panelTitle')}
            className="w-full px-2.5 py-1.5 rounded border border-[var(--border)] bg-transparent font-mono text-[12px]"
          />
          {hl && (
            <div className="rounded border border-[var(--border)] p-2 font-mono text-[11px] whitespace-pre-wrap max-h-32 overflow-y-auto" aria-label={t('source')}>
              {text.slice(0, hl.start)}
              <mark className="bg-amber-200 dark:bg-amber-700 rounded px-0.5">{text.slice(hl.start, hl.end)}</mark>
              {text.slice(hl.end)}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void run(text)} disabled={!text.trim()} className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary,#2563eb)] px-3 py-2 text-white font-semibold disabled:opacity-50 cursor-pointer">
              <Wand2 className="h-3.5 w-3.5" /> {t('fill')}
            </button>
            <button type="button" onClick={() => { onTextChange(''); setResult(null); }} className="rounded-lg border border-[var(--border)] px-3 py-2 cursor-pointer">
              {t('clear')}
            </button>
            {result && <span className="text-[11px]" role="status">{filled ? t('filled', { count: filled }) : t('nothingFound')}</span>}
          </div>
          {result?.detectedClientName && !result.fields.clientId.value && (
            <button type="button" onClick={() => onCreateClient(result.detectedClientName!)} className="inline-flex items-center gap-1 rounded-lg border border-amber-400 px-2.5 py-1.5 text-amber-700 dark:text-amber-300 cursor-pointer">
              <UserPlus className="h-3.5 w-3.5" /> {t('createClient', { name: result.detectedClientName })}
            </button>
          )}
          {result && result.warnings.length > 0 && (
            <div className="text-[11px] text-amber-700 dark:text-amber-300">
              <span className="font-semibold">{t('warnings')}: </span>
              {result.warnings.map((w) => tr(locale, w)).join(' · ')}
            </div>
          )}
          {result && result.unparsed.length > 0 && (
            <div className="text-[11px]">
              <span className="font-semibold">{t('unparsed')}: </span>
              {result.unparsed.map((u, i) => <span key={i} className="mr-1 inline-block rounded bg-[var(--surface)] border border-[var(--border)] px-1.5 py-0.5 font-mono">{u}</span>)}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Small marker next to an auto-filled field: none for high, "à vérifier" for medium, amber "incertain" for low. */
export function FillBadge({ confidence, locale }: { confidence: Confidence | undefined; locale: string }) {
  if (!confidence || confidence === 'high') return null;
  return confidence === 'medium'
    ? <span className="ml-1 rounded bg-sky-100 px-1 text-[10px] font-semibold text-sky-800 dark:bg-sky-900/50 dark:text-sky-200">{tr(locale, 'dispatchMessage.toVerify')}</span>
    : <span className="ml-1 rounded bg-amber-200 px-1 text-[10px] font-semibold text-amber-900 dark:bg-amber-800 dark:text-amber-100">{tr(locale, 'dispatchMessage.uncertain')}</span>;
}
