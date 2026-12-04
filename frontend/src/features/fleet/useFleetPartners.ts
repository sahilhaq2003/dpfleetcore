import { useEffect, useState } from 'react';
import { apiFetch } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { DEFAULT_FLEET_PARTNERS, normalizeFleetPartners, type FleetPartnersSetting } from '../../shared/fleet/partners.ts';

/** One request per company per session; switching company loads that company's setting. */
const cache = new Map<string, Promise<FleetPartnersSetting>>();
const CHANGED = 'dpfc:fleet-partners-changed';

/** After saving the partner list: drop the cached copy and tell every screen to reload it. */
export function fleetPartnersChanged(companyId: string, next?: FleetPartnersSetting) {
  if (next) cache.set(companyId, Promise.resolve(normalizeFleetPartners(next)));
  else cache.delete(companyId);
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: companyId }));
}

/**
 * The active company's fleet-partner setting (owner colours, partner ownership, partner SUPPLIER).
 * Off for every company unless switched on for it (FMJ). While loading, behaves as off.
 */
export function useFleetPartners(token: string | null | undefined): FleetPartnersSetting {
  const companyId = useAuthStore((s) => s.user?.activeCompany?.id ?? '');
  const [setting, setSetting] = useState<FleetPartnersSetting>(DEFAULT_FLEET_PARTNERS);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const on = (e: Event) => { if ((e as CustomEvent<string>).detail === companyId) setVersion((v) => v + 1); };
    window.addEventListener(CHANGED, on);
    return () => window.removeEventListener(CHANGED, on);
  }, [companyId]);
  useEffect(() => {
    if (!token || !companyId) { setSetting(DEFAULT_FLEET_PARTNERS); return; }
    let cancelled = false;
    let request = cache.get(companyId);
    if (!request) {
      request = apiFetch<unknown>('/api/v1/fleet/partners', { token })
        .then(normalizeFleetPartners)
        .catch(() => { cache.delete(companyId); return DEFAULT_FLEET_PARTNERS; });
      cache.set(companyId, request);
    }
    void request.then((s) => { if (!cancelled) setSetting(s); });
    return () => { cancelled = true; };
  }, [token, companyId, version]);
  return setting;
}
