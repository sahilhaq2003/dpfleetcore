import { useEffect, useMemo, useState } from 'react';
import { Globe2, CheckCircle2 } from 'lucide-react';
import { apiFetch } from '../../services/api/client.ts';
import { setCompanyRegion } from './companyRegion.ts';
import { COUNTRY_TIME_ZONES, countryForZone, findCountry, primaryZoneForCountry, zoneCityLabel, zoneOffsetLabel } from './countryTimeZones.ts';

interface CompanyProfile {
  country: string;
  timeZone: string;
}

/** Settings → Region: pick the company's country, then one of that country's time zones. */
export function RegionSettingsCard({ token, isFr }: { token: string; isFr: boolean }) {
  const [country, setCountry] = useState('');
  const [timeZone, setTimeZone] = useState('');
  const [saved, setSaved] = useState<CompanyProfile | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let cancelled = false;
    apiFetch<CompanyProfile>('/api/v1/company/profile', { token })
      .then((p) => {
        if (cancelled || !p) return;
        const c = findCountry(p.country) ?? countryForZone(p.timeZone);
        setCountry(c?.code ?? 'CA');
        setTimeZone(p.timeZone);
        setSaved({ country: p.country, timeZone: p.timeZone });
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [token]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const countries = useMemo(
    () => [...COUNTRY_TIME_ZONES].sort((a, b) => (isFr ? a.fr : a.en).localeCompare(isFr ? b.fr : b.en, isFr ? 'fr' : 'en')),
    [isFr],
  );
  const selected = findCountry(country);
  // Keep a stored zone visible even if it's not in this country's list.
  const zones = selected ? (selected.zones.includes(timeZone) || !timeZone ? selected.zones : [timeZone, ...selected.zones]) : [];

  function onCountryChange(code: string) {
    setCountry(code);
    setMessage(null);
    // Auto-adjust: switch to the selected country's main time zone.
    const zone = primaryZoneForCountry(code);
    if (zone) setTimeZone(zone);
  }

  const dirty = !!saved && (saved.country !== country || saved.timeZone !== timeZone);

  async function save() {
    setBusy(true);
    setMessage(null);
    try {
      const p = await apiFetch<CompanyProfile>('/api/v1/company/profile', {
        method: 'PATCH',
        token,
        body: JSON.stringify({ country, timeZone }),
      });
      setSaved({ country: p.country, timeZone: p.timeZone });
      setCompanyRegion({ country: p.country, timeZone: p.timeZone });
      setMessage({ ok: true, text: isFr ? 'Région enregistrée.' : 'Region saved.' });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : isFr ? 'Échec de l’enregistrement.' : 'Save failed.' });
    } finally {
      setBusy(false);
    }
  }

  let localTime = '';
  try {
    localTime = timeZone
      ? new Intl.DateTimeFormat(isFr ? 'fr-CA' : 'en-CA', { timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit' }).format(now)
      : '';
  } catch { /* invalid zone */ }

  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 space-y-3">
      <h2 className="text-sm font-semibold flex items-center gap-2">
        <Globe2 className="h-4 w-4" />
        {isFr ? 'Région & fuseau horaire' : 'Region & time zone'}
      </h2>
      <p className="text-xs text-[var(--text-muted)]">
        {isFr
          ? 'Choisissez le pays de l’entreprise : le fuseau horaire s’ajuste automatiquement. Il sert aux dates des bons, aux feuilles de temps, aux rappels et aux cartes.'
          : 'Choose the company’s country — the time zone adjusts automatically. It’s used for job dates, timesheets, reminders and maps.'}
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="space-y-1 text-xs">
          <span className="font-medium">{isFr ? 'Pays' : 'Country'}</span>
          <select
            value={country}
            onChange={(e) => onCountryChange(e.target.value)}
            disabled={!saved}
            className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm"
          >
            {!selected && <option value="">{isFr ? '— Choisir —' : '— Select —'}</option>}
            {countries.map((c) => (
              <option key={c.code} value={c.code}>{isFr ? c.fr : c.en}</option>
            ))}
          </select>
        </label>
        <label className="space-y-1 text-xs">
          <span className="font-medium">{isFr ? 'Fuseau horaire' : 'Time zone'}</span>
          {zones.length > 1 ? (
            <select
              value={timeZone}
              onChange={(e) => { setTimeZone(e.target.value); setMessage(null); }}
              disabled={!saved}
              className="w-full rounded-md border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 text-sm"
            >
              {zones.map((z) => (
                <option key={z} value={z}>{zoneCityLabel(z)} ({zoneOffsetLabel(z, now)})</option>
              ))}
            </select>
          ) : (
            <div className="w-full rounded-md border border-[var(--border)] bg-[var(--surface-muted,transparent)] px-2.5 py-2 text-sm text-[var(--text-muted)]">
              {timeZone ? `${zoneCityLabel(timeZone)} (${zoneOffsetLabel(timeZone, now)})` : '—'}
            </div>
          )}
          <span className="block text-[11px] text-[var(--text-muted)]">
            {zones.length > 1
              ? isFr ? 'Réglé automatiquement sur le fuseau principal du pays — modifiable si votre entreprise est dans une autre région.' : 'Set automatically to the country’s main zone — change it if your company is in another region.'
              : isFr ? 'Réglé automatiquement selon le pays.' : 'Set automatically from the country.'}
          </span>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-[var(--text-muted)]">
          {localTime && <>{isFr ? 'Heure locale : ' : 'Local time: '}<span className="font-mono">{localTime}</span> · <span className="font-mono">{timeZone}</span></>}
        </span>
        <div className="flex items-center gap-3">
          {message && (
            <span className={message.ok ? 'text-[var(--success)] flex items-center gap-1' : 'text-[var(--danger)]'}>
              {message.ok && <CheckCircle2 className="h-3.5 w-3.5" />}{message.text}
            </span>
          )}
          <button
            type="button"
            onClick={() => void save()}
            disabled={!dirty || busy}
            className="px-3 py-1.5 rounded-md bg-[var(--primary)] text-white font-medium disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed"
          >
            {busy ? (isFr ? 'Enregistrement…' : 'Saving…') : isFr ? 'Enregistrer' : 'Save'}
          </button>
        </div>
      </div>
    </section>
  );
}
