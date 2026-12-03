import { useEffect, useState } from 'react';
import { apiFetch } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { DEFAULT_FLEET_PARTNERS, normalizeFleetPartners, type FleetPartnersSetting } from '../../shared/fleet/partners.ts';

/** One request per company per session; switching company loads that company's setting. */
const cache = new Map<string, Promise<FleetPartnersSetting>>();

/**
 * The active company's fleet-partner setting (owner colours, partner ownership, partner SUPPLIER).
 * Off for every company unless switched on for it (FMJ). While loading, behaves as off.
 */
export function useFleetPartners(token: string | null | undefined): FleetPartnersSetting {
  const companyId = useAuthStore((s) => s.user?.activeCompany?.id ?? '');
  const [setting, setSetting] = useState<FleetPartnersSetting>(DEFAULT_FLEET_PARTNERS);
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
  }, [token, companyId]);
  return setting;
}
