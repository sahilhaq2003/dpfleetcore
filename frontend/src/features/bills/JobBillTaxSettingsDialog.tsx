import { useEffect, useId, useMemo, useState } from 'react';
import { Lock, Percent, RotateCcw, X } from 'lucide-react';
import { apiFetch, ApiClientError } from '../../services/api/client.ts';
import { DEFAULT_JOB_BILL_TAXES, jobBillTaxBreakdown, type JobBillTaxSettings } from '../../shared/export/jobBillsSheet.ts';

export type JobBillTaxState = JobBillTaxSettings & { canEdit: boolean };

/**
 * Company setting: optional deduction + GST/QST on Job Bills (FMJ workbook: Total → −5% → TOTAL → +GST +QST).
 * Admins edit it; everyone else sees the current rates read-only.
 */
export function JobBillTaxSettingsDialog({
  token,
  fr,
  currency,
  value,
  onClose,
  onSaved,
}: {
  token: string;
  fr: boolean;
  currency: string;
  value: JobBillTaxState;
  onClose: () => void;
  onSaved: (next: JobBillTaxState) => void;
}) {
  const titleId = useId();
  const [enabled, setEnabled] = useState(value.enabled);
  const [label, setLabel] = useState(value.deductionLabel);
  const [deductionPct, setDeductionPct] = useState(String(value.deductionPct));
  const [gstPct, setGstPct] = useState(String(value.gstPct));
  const [qstPct, setQstPct] = useState(String(value.qstPct));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const readOnly = !value.canEdit;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const parsed = useMemo(() => {
    const n = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(',', '.')));
    return { deductionPct: n(deductionPct), gstPct: n(gstPct), qstPct: n(qstPct) };
  }, [deductionPct, gstPct, qstPct]);
  const invalid = (n: number) => !Number.isFinite(n) || n < 0 || n > 100 || Math.round(n * 1000) !== n * 1000;
  const errors = {
    label: !label.trim() ? (fr ? 'Nom requis' : 'Name required') : '',
    deductionPct: invalid(parsed.deductionPct) ? (fr ? '0 à 100, 3 décimales max.' : '0 to 100, up to 3 decimals') : '',
    gstPct: invalid(parsed.gstPct) ? (fr ? '0 à 100, 3 décimales max.' : '0 to 100, up to 3 decimals') : '',
    qstPct: invalid(parsed.qstPct) ? (fr ? '0 à 100, 3 décimales max.' : '0 to 100, up to 3 decimals') : '',
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const money = useMemo(
    () => new Intl.NumberFormat(fr ? 'fr-CA' : 'en-CA', { style: 'currency', currency: currency || 'CAD' }),
    [fr, currency],
  );
  const example = hasErrors
    ? null
    : jobBillTaxBreakdown(1000, { enabled: true, deductionLabel: label, ...parsed });

  async function save() {
    if (readOnly || hasErrors) return;
    setSaving(true);
    setError('');
    try {
      const next = await apiFetch<JobBillTaxState>('/api/v1/bills/tax-settings', {
        method: 'PUT',
        token,
        body: JSON.stringify({ enabled, deductionLabel: label.trim(), ...parsed }),
      });
      onSaved(next);
      onClose();
    } catch (e) {
      setError(e instanceof ApiClientError && e.status === 403
        ? (fr ? 'Seul un administrateur peut modifier ces taux.' : 'Only an administrator can change these rates.')
        : fr ? 'Échec de l’enregistrement.' : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  function resetDefaults() {
    setLabel(fr && DEFAULT_JOB_BILL_TAXES.deductionLabel === 'Deduction' ? 'Déduction' : DEFAULT_JOB_BILL_TAXES.deductionLabel);
    setDeductionPct(String(DEFAULT_JOB_BILL_TAXES.deductionPct));
    setGstPct(String(DEFAULT_JOB_BILL_TAXES.gstPct));
    setQstPct(String(DEFAULT_JOB_BILL_TAXES.qstPct));
  }

  const field = 'w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm disabled:opacity-70';
  const pctInput = (id: string, labelText: string, hint: string, v: string, set: (s: string) => void, err: string) => (
    <div>
      <label htmlFor={id} className="mb-1 block text-xs font-semibold">{labelText}</label>
      <div className="relative">
        <input
          id={id}
          inputMode="decimal"
          value={v}
          onChange={(e) => set(e.target.value)}
          disabled={readOnly || !enabled}
          aria-invalid={Boolean(err)}
          aria-describedby={`${id}-hint`}
          className={`${field} pr-8 text-right tabular-nums ${err ? 'border-red-400' : ''}`}
        />
        <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-[var(--text-muted)]">%</span>
      </div>
      <p id={`${id}-hint`} className={`mt-1 text-[11px] ${err ? 'text-red-600' : 'text-[var(--text-muted)]'}`}>{err || hint}</p>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-[2px]" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--border)] px-5 py-4">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300">
              <Percent className="h-4 w-4" />
            </span>
            <div>
              <h2 id={titleId} className="text-base font-bold">{fr ? 'Déduction et taxes' : 'Deduction & taxes'}</h2>
              <p className="text-xs text-[var(--text-muted)]">
                {fr ? 'Colonnes calculées des factures de travail, à l’écran et dans Excel.' : 'Calculated Job Bills columns, on screen and in Excel.'}
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={fr ? 'Fermer' : 'Close'} className="rounded-lg p-1.5 text-[var(--text-muted)] hover:bg-[var(--bg)] cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4 px-5 py-4">
          {readOnly && (
            <div className="flex items-center gap-2 rounded-lg bg-[var(--bg)] px-3 py-2 text-xs text-[var(--text-muted)]">
              <Lock className="h-3.5 w-3.5 shrink-0" />
              {fr ? 'Lecture seule — un administrateur peut modifier ces taux.' : 'Read-only — an administrator can change these rates.'}
            </div>
          )}

          <label className="flex cursor-pointer items-center justify-between gap-3 rounded-xl border border-[var(--border)] px-3.5 py-3">
            <span>
              <span className="block text-sm font-semibold">{fr ? 'Afficher la déduction et les taxes' : 'Show deduction & taxes'}</span>
              <span className="block text-xs text-[var(--text-muted)]">
                {fr ? 'TOTAL → − déduction → NET → + TPS + TVQ → TOTAL AVEC TAXES' : 'TOTAL → − deduction → NET → + GST + QST → TOTAL WITH TAX'}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              disabled={readOnly}
              onClick={() => setEnabled((v) => !v)}
              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:cursor-not-allowed ${enabled ? 'bg-[var(--primary,#2563eb)]' : 'bg-zinc-300 dark:bg-zinc-600'}`}
            >
              <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </button>
          </label>

          <div className={`grid gap-3 sm:grid-cols-2 ${enabled ? '' : 'opacity-60'}`}>
            <div className="sm:col-span-2">
              <label htmlFor={`${titleId}-label`} className="mb-1 block text-xs font-semibold">{fr ? 'Nom de la déduction' : 'Deduction name'}</label>
              <input
                id={`${titleId}-label`}
                value={label}
                maxLength={40}
                onChange={(e) => setLabel(e.target.value)}
                disabled={readOnly || !enabled}
                placeholder={fr ? 'ex. Commission' : 'e.g. Commission'}
                className={`${field} ${errors.label ? 'border-red-400' : ''}`}
              />
              {errors.label && <p className="mt-1 text-[11px] text-red-600">{errors.label}</p>}
            </div>
            {pctInput(`${titleId}-ded`, fr ? 'Déduction' : 'Deduction', fr ? 'Retirée du TOTAL' : 'Taken off the TOTAL', deductionPct, setDeductionPct, errors.deductionPct)}
            {pctInput(`${titleId}-gst`, 'TPS / GST', fr ? 'Sur le NET' : 'On the NET amount', gstPct, setGstPct, errors.gstPct)}
            {pctInput(`${titleId}-qst`, 'TVQ / QST', fr ? 'Sur le NET' : 'On the NET amount', qstPct, setQstPct, errors.qstPct)}
          </div>

          {enabled && example && (
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs dark:border-amber-900 dark:bg-amber-950/20">
              <div className="mb-1.5 font-semibold">{fr ? 'Exemple sur' : 'Example on'} {money.format(1000)}</div>
              <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-0.5 tabular-nums">
                <dt className="text-[var(--text-muted)]">{label || (fr ? 'Déduction' : 'Deduction')} {parsed.deductionPct}%</dt><dd className="text-right">−{money.format(example.deduction!)}</dd>
                <dt className="text-[var(--text-muted)]">{fr ? 'Net' : 'Net'}</dt><dd className="text-right">{money.format(example.netTotal!)}</dd>
                <dt className="text-[var(--text-muted)]">TPS/GST {parsed.gstPct}%</dt><dd className="text-right">+{money.format(example.gst!)}</dd>
                <dt className="text-[var(--text-muted)]">TVQ/QST {parsed.qstPct}%</dt><dd className="text-right">+{money.format(example.qst!)}</dd>
                <dt className="border-t border-amber-200 pt-1 font-bold dark:border-amber-900">{fr ? 'Total avec taxes' : 'Total with tax'}</dt>
                <dd className="border-t border-amber-200 pt-1 text-right font-bold dark:border-amber-900">{money.format(example.totalWithTax!)}</dd>
              </dl>
            </div>
          )}

          {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--bg)]/40 px-5 py-3">
          {!readOnly ? (
            <button type="button" onClick={resetDefaults} disabled={!enabled} className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text)] cursor-pointer disabled:opacity-50">
              <RotateCcw className="h-3.5 w-3.5" /> {fr ? 'Taux du Québec par défaut' : 'Reset to Quebec defaults'}
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-[var(--border)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg)] cursor-pointer">
              {readOnly ? (fr ? 'Fermer' : 'Close') : fr ? 'Annuler' : 'Cancel'}
            </button>
            {!readOnly && (
              <button type="button" onClick={() => void save()} disabled={saving || hasErrors} className="rounded-lg bg-[var(--primary,#2563eb)] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer">
                {saving ? (fr ? 'Enregistrement…' : 'Saving…') : fr ? 'Enregistrer' : 'Save'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
