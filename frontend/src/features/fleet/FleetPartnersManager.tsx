/**
 * Manage the company's vehicle partners (FMJ: Abdul, Elie…): add, rename, change colour, remove.
 * Renaming updates the partner's trucks and partner bills; a partner that still owns trucks can't
 * be removed (move the trucks first); at least one partner stays.
 */
import { useEffect, useState } from 'react';
import { Handshake, Loader2, Plus, Trash2, X } from 'lucide-react';
import { apiFetch, ApiClientError } from '../../services/api/client.ts';
import { appConfirm } from '../../components/ui/AppDialog';
import { useAuthStore } from '../../stores/authStore.ts';
import { PARTNER_COLORS, partnerKey, type FleetPartnersSetting, type PartnerColor } from '../../shared/fleet/partners.ts';
import { fieldInput, primaryBtn, secondaryBtn } from '../../components/ui/WorkspacePrimitives.tsx';
import { OWNERSHIP_BADGE_CLASS } from './fleetHelpers.ts';
import { fleetPartnersChanged } from './useFleetPartners.ts';

const SWATCH: Record<PartnerColor, string> = {
  red: 'bg-red-500', purple: 'bg-purple-500', amber: 'bg-amber-400', blue: 'bg-blue-500',
  green: 'bg-green-500', teal: 'bg-teal-500', pink: 'bg-pink-500', orange: 'bg-orange-500',
};

type Row = { key: string; name: string; color: PartnerColor; previousName: string | null };

export function FleetPartnersManager({ open, onClose, setting, truckCounts }: {
  open: boolean;
  onClose: () => void;
  setting: FleetPartnersSetting;
  /** Active trucks per partner (by partner key), to warn before removing. */
  truckCounts: Record<string, number>;
}) {
  const { accessToken, locale, user } = useAuthStore();
  const fr = locale === 'fr-CA';
  const [rows, setRows] = useState<Row[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setRows(setting.partners.map((p, i) => ({ key: `p${i}-${p.name}`, name: p.name, color: p.color, previousName: p.name })));
    setError('');
  }, [open, setting]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !saving) onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, saving, onClose]);

  if (!open) return null;

  const nextColor = (): PartnerColor => PARTNER_COLORS.find((c) => !rows.some((r) => r.color === c)) ?? 'amber';
  const update = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));

  async function remove(row: Row) {
    const trucks = row.previousName ? truckCounts[partnerKey(row.previousName)] ?? 0 : 0;
    if (trucks > 0) {
      setError(fr
        ? `${row.previousName} possède encore ${trucks} camion(s). Changez d’abord le propriétaire de ces camions (page Flotte → Modifier).`
        : `${row.previousName} still owns ${trucks} truck(s). Change the owner of those trucks first (Fleet → Edit).`);
      return;
    }
    if (rows.length <= 1) {
      setError(fr ? 'Gardez au moins un partenaire.' : 'Keep at least one partner.');
      return;
    }
    if (row.previousName) {
      const ok = await appConfirm({
        title: fr ? `Retirer ${row.previousName} ?` : `Remove ${row.previousName}?`,
        message: fr ? 'Le partenaire ne sera plus proposé. Ses anciennes factures restent dans l’historique.' : 'They won’t be offered any more. Their past bills stay in the history.',
        tone: 'danger', confirmLabel: fr ? 'Retirer' : 'Remove', cancelLabel: fr ? 'Annuler' : 'Cancel',
      });
      if (!ok) return;
    }
    setError('');
    setRows((rs) => rs.filter((r) => r.key !== row.key));
  }

  async function save() {
    if (!accessToken) return;
    const cleaned = rows.map((r) => ({ ...r, name: r.name.trim() }));
    if (cleaned.some((r) => !r.name)) { setError(fr ? 'Chaque partenaire doit avoir un nom.' : 'Every partner needs a name.'); return; }
    const keys = cleaned.map((r) => partnerKey(r.name));
    if (new Set(keys).size !== keys.length) { setError(fr ? 'Deux partenaires ont le même nom.' : 'Two partners have the same name.'); return; }
    if (!cleaned.length) { setError(fr ? 'Gardez au moins un partenaire.' : 'Keep at least one partner.'); return; }
    setSaving(true);
    setError('');
    try {
      const saved = await apiFetch<FleetPartnersSetting>('/api/v1/fleet/partners', {
        method: 'PUT',
        token: accessToken,
        body: JSON.stringify({ partners: cleaned.map((r) => ({ name: r.name, color: r.color, previousName: r.previousName })) }),
      });
      fleetPartnersChanged(user?.activeCompany?.id ?? '', saved);
      onClose();
    } catch (x) {
      const inUse = x instanceof ApiClientError && x.code === 'PARTNER_IN_USE';
      const trucks = inUse ? ((x.details as { trucks?: string[] } | null)?.trucks ?? []).join(', ') : '';
      setError(inUse
        ? (fr ? `Ce partenaire possède encore des camions : ${trucks}. Changez-en d’abord le propriétaire.` : `This partner still owns trucks: ${trucks}. Change their owner first.`)
        : x instanceof ApiClientError ? `${x.code}: ${x.messageKey}` : (fr ? 'Échec de l’enregistrement.' : 'Could not save.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-3" onClick={() => !saving && onClose()}>
      <div className="w-full max-w-lg max-h-[88dvh] overflow-y-auto rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="partners-title">
        <div className="px-5 py-4 border-b border-[var(--border)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="h-9 w-9 rounded-xl bg-[#0F172A] text-white flex items-center justify-center"><Handshake className="h-4.5 w-4.5" /></span>
            <div>
              <h2 id="partners-title" className="text-sm font-bold">{fr ? 'Partenaires de véhicules' : 'Vehicle partners'}</h2>
              <p className="text-[11px] text-[var(--text-muted)]">{fr ? 'Propriétaires des camions partenaires et leur couleur dans la flotte.' : 'Owners of partner trucks and their colour in the fleet.'}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} disabled={saving} className="p-1.5 rounded-lg hover:bg-[var(--bg)] cursor-pointer" aria-label={fr ? 'Fermer' : 'Close'}><X className="h-4 w-4" /></button>
        </div>

        <div className="p-5 space-y-3">
          {rows.map((r) => {
            const trucks = r.previousName ? truckCounts[partnerKey(r.previousName)] ?? 0 : 0;
            const renamed = r.previousName && partnerKey(r.previousName) !== partnerKey(r.name) && r.name.trim();
            return (
              <div key={r.key} className="rounded-xl border border-[var(--border)] p-3 space-y-2.5">
                <div className="flex items-center gap-2">
                  <input value={r.name} onChange={(e) => update(r.key, { name: e.target.value })} maxLength={120}
                    placeholder={fr ? 'Nom du partenaire' : 'Partner name'} className={`${fieldInput} flex-1`} aria-label={fr ? 'Nom du partenaire' : 'Partner name'} />
                  <button type="button" onClick={() => void remove(r)} title={fr ? 'Retirer' : 'Remove'} aria-label={fr ? `Retirer ${r.name}` : `Remove ${r.name}`}
                    className="shrink-0 h-10 w-10 inline-flex items-center justify-center rounded-xl border border-red-200 text-red-600 hover:bg-red-50 cursor-pointer"><Trash2 className="h-4 w-4" /></button>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label={fr ? 'Couleur' : 'Colour'}>
                    {PARTNER_COLORS.map((c) => (
                      <button key={c} type="button" role="radio" aria-checked={r.color === c} aria-label={c} onClick={() => update(r.key, { color: c })}
                        className={`h-7 w-7 rounded-full ${SWATCH[c]} cursor-pointer transition ${r.color === c ? 'ring-2 ring-offset-2 ring-[#0F172A] dark:ring-white scale-110' : 'opacity-70 hover:opacity-100'}`} />
                    ))}
                  </div>
                  <span className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-semibold ${OWNERSHIP_BADGE_CLASS[r.color]}`}>{r.name.trim() || (fr ? 'Aperçu' : 'Preview')}</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">
                  {r.previousName ? `${trucks} ${fr ? 'camion(s)' : 'truck(s)'}` : (fr ? 'Nouveau partenaire' : 'New partner')}
                  {renamed && <span className="text-amber-700"> · {fr ? `renommé de « ${r.previousName} » — ses camions et factures suivront` : `renamed from “${r.previousName}” — their trucks and bills will follow`}</span>}
                </div>
              </div>
            );
          })}

          <button type="button" onClick={() => setRows((rs) => [...rs, { key: `new-${Date.now()}`, name: '', color: nextColor(), previousName: null }])}
            className="w-full h-11 rounded-xl border-2 border-dashed border-[var(--border)] text-xs font-semibold text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--bg)] inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Plus className="h-4 w-4" /> {fr ? 'Ajouter un partenaire' : 'Add a partner'}
          </button>

          {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
        </div>

        <div className="px-5 py-3.5 border-t border-[var(--border)] bg-[var(--bg)]/50 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={saving} className={secondaryBtn}>{fr ? 'Annuler' : 'Cancel'}</button>
          <button type="button" onClick={() => void save()} disabled={saving} className={primaryBtn}>
            {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}{fr ? 'Enregistrer' : 'Save partners'}
          </button>
        </div>
      </div>
    </div>
  );
}
