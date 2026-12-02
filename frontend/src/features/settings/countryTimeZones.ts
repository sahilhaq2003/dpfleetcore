import { COUNTRY_ZONE_DATA } from './countryZoneData.ts';

/**
 * Every country (ISO 3166-1) with its IANA time zones, for Settings → Region.
 * The first zone is the country's main zone and is applied automatically when the country is chosen.
 */
export interface CountryZones {
  code: string; // ISO 3166-1 alpha-2
  en: string;
  fr: string;
  zones: string[];
}

function displayNames(locale: string): Intl.DisplayNames | null {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' });
  } catch {
    return null;
  }
}

const enNames = displayNames('en');
const frNames = displayNames('fr-CA');

export const COUNTRY_TIME_ZONES: CountryZones[] = Object.entries(COUNTRY_ZONE_DATA).map(([code, zones]) => ({
  code,
  en: enNames?.of(code) ?? code,
  fr: frNames?.of(code) ?? enNames?.of(code) ?? code,
  zones: zones.map(([zone]) => zone),
}));

export function findCountry(code: string | null | undefined): CountryZones | undefined {
  const cc = code?.toUpperCase();
  return COUNTRY_TIME_ZONES.find((c) => c.code === cc);
}

/** The main time zone of a country — what the system switches to when the country changes. */
export function primaryZoneForCountry(code: string | null | undefined): string | undefined {
  return findCountry(code)?.zones[0];
}

/** The country a zone belongs to (used when the stored country is missing). */
export function countryForZone(zone: string): CountryZones | undefined {
  return COUNTRY_TIME_ZONES.find((c) => c.zones.includes(zone));
}

/** Coordinates of the principal city of a country's main zone (used to centre maps). */
export function countryAnchor(code: string | null | undefined): { lat: number; lng: number } | undefined {
  const first = COUNTRY_ZONE_DATA[(code ?? '').toUpperCase()]?.[0];
  return first ? { lat: first[1], lng: first[2] } : undefined;
}

/** "UTC−05:00" style offset of a zone right now. */
export function zoneOffsetLabel(zone: string, at = new Date()): string {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: zone, timeZoneName: 'longOffset' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName')?.value;
    return part === 'GMT' ? 'UTC+00:00' : (part ?? '').replace('GMT', 'UTC');
  } catch {
    return '';
  }
}

/** "Toronto" from "America/Toronto", "Buenos Aires" from "America/Argentina/Buenos_Aires". */
export function zoneCityLabel(zone: string): string {
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ');
}
