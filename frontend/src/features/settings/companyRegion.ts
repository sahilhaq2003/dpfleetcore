import { useEffect, useState } from 'react';
import { apiFetch } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { countryAnchor } from './countryTimeZones.ts';

/**
 * The active company's country + time zone (Settings → Region), shared by every map.
 * Fetched once per session and cached; Settings calls setCompanyRegion() after a save.
 */
export interface CompanyRegion {
  country: string;
  timeZone: string;
}

export interface MapView {
  center: { lat: number; lng: number };
  zoom: number;
}

/** Default map view per country: its main business area, zoomed to suit the country's size. */
const COUNTRY_MAP_VIEWS: Record<string, MapView> = {
  CA: { center: { lat: 45.5017, lng: -73.5673 }, zoom: 10 }, // Montréal (previous app default)
  US: { center: { lat: 39.8283, lng: -98.5795 }, zoom: 4 },
  MX: { center: { lat: 19.4326, lng: -99.1332 }, zoom: 9 },
  FR: { center: { lat: 48.8566, lng: 2.3522 }, zoom: 9 },
  BE: { center: { lat: 50.8503, lng: 4.3517 }, zoom: 9 },
  CH: { center: { lat: 46.9480, lng: 7.4474 }, zoom: 8 },
  LU: { center: { lat: 49.6116, lng: 6.1319 }, zoom: 10 },
  GB: { center: { lat: 51.5074, lng: -0.1278 }, zoom: 9 },
  IE: { center: { lat: 53.3498, lng: -6.2603 }, zoom: 9 },
  DE: { center: { lat: 52.5200, lng: 13.4050 }, zoom: 9 },
  NL: { center: { lat: 52.3676, lng: 4.9041 }, zoom: 9 },
  ES: { center: { lat: 40.4168, lng: -3.7038 }, zoom: 9 },
  PT: { center: { lat: 38.7223, lng: -9.1393 }, zoom: 9 },
  IT: { center: { lat: 41.9028, lng: 12.4964 }, zoom: 9 },
  PL: { center: { lat: 52.2297, lng: 21.0122 }, zoom: 9 },
  SE: { center: { lat: 59.3293, lng: 18.0686 }, zoom: 9 },
  NO: { center: { lat: 59.9139, lng: 10.7522 }, zoom: 9 },
  TR: { center: { lat: 41.0082, lng: 28.9784 }, zoom: 9 },
  MA: { center: { lat: 33.5731, lng: -7.5898 }, zoom: 9 },
  DZ: { center: { lat: 36.7538, lng: 3.0588 }, zoom: 9 },
  TN: { center: { lat: 36.8065, lng: 10.1815 }, zoom: 9 },
  SN: { center: { lat: 14.7167, lng: -17.4677 }, zoom: 10 },
  CI: { center: { lat: 5.3600, lng: -4.0083 }, zoom: 10 },
  CM: { center: { lat: 4.0511, lng: 9.7679 }, zoom: 10 },
  NG: { center: { lat: 6.5244, lng: 3.3792 }, zoom: 10 },
  EG: { center: { lat: 30.0444, lng: 31.2357 }, zoom: 9 },
  KE: { center: { lat: -1.2921, lng: 36.8219 }, zoom: 10 },
  ZA: { center: { lat: -26.2041, lng: 28.0473 }, zoom: 9 },
  HT: { center: { lat: 18.5944, lng: -72.3074 }, zoom: 10 },
  DO: { center: { lat: 18.4861, lng: -69.9312 }, zoom: 10 },
  JM: { center: { lat: 18.0179, lng: -76.8099 }, zoom: 10 },
  CO: { center: { lat: 4.7110, lng: -74.0721 }, zoom: 9 },
  PE: { center: { lat: -12.0464, lng: -77.0428 }, zoom: 9 },
  CL: { center: { lat: -33.4489, lng: -70.6693 }, zoom: 9 },
  AR: { center: { lat: -34.6037, lng: -58.3816 }, zoom: 9 },
  BR: { center: { lat: -23.5505, lng: -46.6333 }, zoom: 9 },
  AE: { center: { lat: 25.2048, lng: 55.2708 }, zoom: 9 },
  SA: { center: { lat: 24.7136, lng: 46.6753 }, zoom: 9 },
  QA: { center: { lat: 25.2854, lng: 51.5310 }, zoom: 10 },
  LB: { center: { lat: 33.8938, lng: 35.5018 }, zoom: 10 },
  IN: { center: { lat: 28.6139, lng: 77.2090 }, zoom: 9 },
  PK: { center: { lat: 24.8607, lng: 67.0011 }, zoom: 9 },
  BD: { center: { lat: 23.8103, lng: 90.4125 }, zoom: 10 },
  LK: { center: { lat: 6.9271, lng: 79.8612 }, zoom: 10 },
  NP: { center: { lat: 27.7172, lng: 85.3240 }, zoom: 10 },
  SG: { center: { lat: 1.3521, lng: 103.8198 }, zoom: 11 },
  MY: { center: { lat: 3.1390, lng: 101.6869 }, zoom: 10 },
  TH: { center: { lat: 13.7563, lng: 100.5018 }, zoom: 10 },
  VN: { center: { lat: 10.8231, lng: 106.6297 }, zoom: 10 },
  PH: { center: { lat: 14.5995, lng: 120.9842 }, zoom: 10 },
  ID: { center: { lat: -6.2088, lng: 106.8456 }, zoom: 10 },
  CN: { center: { lat: 31.2304, lng: 121.4737 }, zoom: 9 },
  HK: { center: { lat: 22.3193, lng: 114.1694 }, zoom: 11 },
  JP: { center: { lat: 35.6762, lng: 139.6503 }, zoom: 9 },
  KR: { center: { lat: 37.5665, lng: 126.9780 }, zoom: 10 },
  AU: { center: { lat: -33.8688, lng: 151.2093 }, zoom: 9 },
  NZ: { center: { lat: -36.8485, lng: 174.7633 }, zoom: 9 },
};

export function mapViewForCountry(country: string | null | undefined): MapView {
  const cc = (country ?? '').toUpperCase();
  const tuned = COUNTRY_MAP_VIEWS[cc];
  if (tuned) return tuned;
  // Any other country: its main time-zone city (IANA zone.tab coordinates).
  const anchor = countryAnchor(cc);
  return anchor ? { center: anchor, zoom: 9 } : COUNTRY_MAP_VIEWS.CA!;
}

let cached: { companyId: string; region: CompanyRegion } | null = null;
let inflight: { companyId: string; promise: Promise<CompanyRegion | null> } | null = null;
const listeners = new Set<(r: CompanyRegion) => void>();

function currentCompanyId(): string {
  return useAuthStore.getState().user?.activeCompany?.id ?? '';
}

export function getCompanyRegion(token: string): Promise<CompanyRegion | null> {
  const companyId = currentCompanyId();
  if (cached?.companyId === companyId) return Promise.resolve(cached.region);
  if (inflight?.companyId !== companyId) {
    const promise = apiFetch<{ country?: string; timezone?: string }>('/api/v1/company/preferences', { token })
      .then((p) => {
        const region = { country: (p.country || 'CA').toUpperCase(), timeZone: p.timezone || 'America/Toronto' };
        cached = { companyId, region };
        return region;
      })
      .catch(() => null)
      .finally(() => { if (inflight?.promise === promise) inflight = null; });
    inflight = { companyId, promise };
  }
  return inflight!.promise;
}

/** Called after Settings → Region is saved so open maps pick up the new country. */
export function setCompanyRegion(region: CompanyRegion): void {
  const next = { country: region.country.toUpperCase(), timeZone: region.timeZone };
  cached = { companyId: currentCompanyId(), region: next };
  listeners.forEach((fn) => fn(next));
}

export function useCompanyRegion(token: string | null | undefined): CompanyRegion | null {
  const companyId = useAuthStore((s) => s.user?.activeCompany?.id ?? '');
  const [region, setRegion] = useState<CompanyRegion | null>(cached?.companyId === companyId ? cached.region : null);
  useEffect(() => {
    listeners.add(setRegion);
    if (token) void getCompanyRegion(token).then((r) => { if (r) setRegion(r); });
    return () => { listeners.delete(setRegion); };
  }, [token, companyId]);
  return region;
}
