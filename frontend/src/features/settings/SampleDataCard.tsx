import { useCallback, useEffect, useState } from 'react';
import { Copy, Database, Loader2, Plus, Trash2 } from 'lucide-react';
import { ApiClientError, apiFetch } from '../../services/api/client.ts';
import { appConfirm } from '../../components/ui/AppDialog.tsx';

type Counts = { clients: number; drivers: number; trucks: number; jobs: number; bills: number; timesheets: number; maintenance: number; snow: number; requests: number; documents: number };
type Status = { present: false } | { present: true; createdAt: string; driverLoginEmail: string | null; counts: Counts };
type CreateResult = Extract<Status, { present: true }> & { driverLogin: { email: string; password: string } };

const LABELS: Record<keyof Counts, [string, string]> = {
  clients: ['Clients', 'Clients'], drivers: ['Drivers', 'Chauffeurs'], trucks: ['Trucks', 'Camions'], jobs: ['Jobs', 'Travaux'],
  bills: ['Bills', 'Factures'], timesheets: ['Timesheets', 'Feuilles de temps'], maintenance: ['Maintenance', 'Entretien'],
  snow: ['Snow', 'Neige'], requests: ['Client requests', 'Demandes clients'], documents: ['Truck documents', 'Documents camions'],
};

function errorText(e: unknown, isFr: boolean): string {
  if (e instanceof ApiClientError) {
    if (e.code === 'SAMPLE_DATA_EXISTS') return isFr ? 'Les données d’exemple existent déjà.' : 'Sample data is already added.';
    if (e.code === 'SAMPLE_DATA_NOT_FOUND') return isFr ? 'Aucune donnée d’exemple à supprimer.' : 'There is no sample data to remove.';
    if (e.status === 403) return isFr ? 'Réservé aux administrateurs.' : 'Only company admins can do this.';
  }
  return isFr ? 'L’opération a échoué. Réessayez.' : 'That didn’t work. Please try again.';
}

/** Settings → Sample data: add demo records to try every page, remove them all in one click. */
export function SampleDataCard({ token, isFr }: { token: string; isFr: boolean }) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState<'add' | 'remove' | null>(null);
  const [login, setLogin] = useState<CreateResult['driverLogin'] | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    apiFetch<Status>('/api/v1/sample-data', { token }).then(setStatus).catch(() => setStatus(null));
  }, [token]);
  useEffect(() => { load(); }, [load]);

  async function add() {
    setBusy('add'); setMessage(null);
    try {
      const res = await apiFetch<CreateResult>('/api/v1/sample-data', { method: 'POST', token });
      setStatus(res); setLogin(res.driverLogin);
      setMessage({ ok: true, text: isFr ? 'Données d’exemple ajoutées. Rechargez les autres pages pour les voir.' : 'Sample data added. Open any page to see it.' });
    } catch (e) { setMessage({ ok: false, text: errorText(e, isFr) }); load(); } finally { setBusy(null); }
  }

  async function remove() {
    const ok = await appConfirm({
      title: isFr ? 'Supprimer les données d’exemple ?' : 'Remove sample data?',
      message: isFr
        ? 'Tous les éléments « SAMPLE » seront supprimés définitivement, ainsi que tout ce que vous avez ajouté sur eux pendant vos tests (factures, travaux, feuilles de temps, documents). Vos vraies données ne sont pas touchées.'
        : 'Every “SAMPLE” record is permanently deleted, plus anything you added to them while testing (bills, jobs, timesheets, documents). Your real data is not touched.',
      confirmLabel: isFr ? 'Supprimer' : 'Remove',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy('remove'); setMessage(null);
    try {
      await apiFetch('/api/v1/sample-data', { method: 'DELETE', token });
      setStatus({ present: false }); setLogin(null);
      setMessage({ ok: true, text: isFr ? 'Données d’exemple supprimées.' : 'Sample data removed.' });
    } catch (e) { setMessage({ ok: false, text: errorText(e, isFr) }); load(); } finally { setBusy(null); }
  }

  if (!status) return null; // not allowed or not loaded
  const present = status.present;

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
      <h2 className="text-sm font-semibold flex items-center gap-2">
        <Database className="h-4 w-4" />
        {isFr ? 'Données d’exemple' : 'Sample data'}
        {present && <span className="rounded-full bg-amber-100 text-amber-800 px-2 py-0.5 text-[11px] font-semibold">{isFr ? 'Actives' : 'Active'}</span>}
      </h2>
      <p className="text-xs text-[var(--text-muted)]">
        {isFr
          ? 'Ajoute des clients, chauffeurs, camions, travaux, factures, feuilles de temps, entretiens et demandes marqués « SAMPLE » pour essayer chaque page. Un bouton les supprime tous ensuite.'
          : 'Adds clients, drivers, trucks, jobs, bills, a timesheet, maintenance and requests marked “SAMPLE” so you can try every page. One button removes them all afterwards.'}
      </p>

      {present && (
        <div className="flex flex-wrap gap-1.5 text-[11px]">
          {(Object.keys(LABELS) as Array<keyof Counts>).filter((k) => status.counts[k] > 0).map((k) => (
            <span key={k} className="rounded-md border border-[var(--border)] px-2 py-0.5">
              {LABELS[k][isFr ? 1 : 0]}: <strong>{status.counts[k]}</strong>
            </span>
          ))}
        </div>
      )}

      {present && (login || status.driverLoginEmail) && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg)] p-3 text-xs space-y-1">
          <div className="font-medium">{isFr ? 'Connexion chauffeur d’exemple (application chauffeur)' : 'Sample driver login (driver app)'}</div>
          <div className="font-mono break-all">{login?.email ?? status.driverLoginEmail}</div>
          {login ? (
            <div className="flex items-center gap-2">
              <span className="font-mono">{login.password}</span>
              <button type="button" className="inline-flex items-center gap-1 text-[var(--primary)]" onClick={() => void navigator.clipboard?.writeText(`${login.email}\n${login.password}`)}>
                <Copy className="h-3.5 w-3.5" />{isFr ? 'Copier' : 'Copy'}
              </button>
            </div>
          ) : (
            <div className="text-[var(--text-muted)]">
              {isFr ? 'Mot de passe affiché une seule fois. Pour un nouveau : Chauffeurs → SAMPLE · Driver One → identifiants.' : 'The password was shown once. For a new one: Drivers → SAMPLE · Driver One → login credentials.'}
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 text-xs">
        {message && <span className={message.ok ? 'text-[var(--success)]' : 'text-[var(--danger)]'}>{message.text}</span>}
        {present ? (
          <button type="button" onClick={() => void remove()} disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--danger)] px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {busy === 'remove' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
            {isFr ? 'Supprimer les données d’exemple' : 'Remove sample data'}
          </button>
        ) : (
          <button type="button" onClick={() => void add()} disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--primary)] px-3 py-2 text-sm font-medium text-white disabled:opacity-50">
            {busy === 'add' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {isFr ? 'Ajouter des données d’exemple' : 'Add sample data'}
          </button>
        )}
      </div>
    </section>
  );
}
