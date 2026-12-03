// GENERATED — edit in backend/src/domain, then run npm run sync:frontend
/**
 * Business partners who own trucks in a company's fleet (FMJ: Abdul, Elie). A per-company setting,
 * OFF by default: only a company that has it switched on sees ownership fields, partner colours,
 * and partner-based SUPPLIER auto-fill. Nothing about a specific company is hard-coded in the app.
 */

export const PARTNER_COLORS = ['red', 'purple', 'amber', 'blue', 'green', 'teal', 'pink', 'orange'] as const;
export type PartnerColor = (typeof PARTNER_COLORS)[number];

export interface FleetPartner {
  name: string;
  color: PartnerColor;
}

export interface FleetPartnersSetting {
  enabled: boolean;
  partners: FleetPartner[];
}

export const FLEET_PARTNERS_KEY = 'fleet_partners';
export const DEFAULT_FLEET_PARTNERS: FleetPartnersSetting = { enabled: false, partners: [] };

/** Case/accent/space-insensitive name key ("Élie " = "elie"). */
export function partnerKey(name: string | null | undefined): string {
  return (name ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Read a stored setting defensively; anything invalid is dropped, missing → disabled. */
export function normalizeFleetPartners(value: unknown): FleetPartnersSetting {
  const v = (value && typeof value === 'object' ? value : {}) as { enabled?: unknown; partners?: unknown };
  const seen = new Set<string>();
  const partners: FleetPartner[] = [];
  for (const p of Array.isArray(v.partners) ? v.partners : []) {
    const name = typeof (p as FleetPartner)?.name === 'string' ? (p as FleetPartner).name.trim().slice(0, 120) : '';
    const color = (PARTNER_COLORS as readonly string[]).includes((p as FleetPartner)?.color) ? (p as FleetPartner).color : 'amber';
    if (!name || seen.has(partnerKey(name))) continue;
    seen.add(partnerKey(name));
    partners.push({ name, color });
  }
  return { enabled: v.enabled === true && partners.length > 0, partners };
}

/** The configured partner matching a truck's partner name, if the feature is on. */
export function findPartner(setting: FleetPartnersSetting | null | undefined, name: string | null | undefined): FleetPartner | undefined {
  if (!setting?.enabled) return undefined;
  const key = partnerKey(name);
  return key ? setting.partners.find((p) => partnerKey(p.name) === key) : undefined;
}
