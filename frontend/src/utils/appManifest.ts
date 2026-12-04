import { useEffect } from 'react';
import type { VeloceRole } from '../shared/rbac/abilities.ts';

/**
 * One web app, three installable apps: drivers keep the default manifest, while admins and
 * supervisors get their own (name, home-screen label, start page). The manifest is switched once
 * the user is signed in, so the "install" options inside each dashboard install the right app.
 */
export type AppKind = 'driver' | 'admin' | 'fleet';

const MANIFEST: Record<AppKind, { href: string; title: string }> = {
  driver: { href: '/manifest.webmanifest', title: 'DP FleetCore' },
  admin: { href: '/manifest-admin.webmanifest', title: 'FleetCore Admin' },
  fleet: { href: '/manifest-fleet.webmanifest', title: 'FleetCore Fleet' },
};

export function appKindFor(role: VeloceRole | null | undefined): AppKind {
  if (role === 'supervisor') return 'fleet';
  if (role === 'driver' || role === 'client' || !role) return 'driver';
  return 'admin';
}

export const APP_NAME: Record<AppKind, string> = {
  driver: 'DP FleetCore',
  admin: 'DP FleetCore Admin',
  fleet: 'DP FleetCore Fleet',
};

export function useAppManifest(role: VeloceRole | null | undefined) {
  useEffect(() => {
    const kind = appKindFor(role);
    const { href, title } = MANIFEST[kind];
    const link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
    if (link && link.getAttribute('href') !== href) link.setAttribute('href', href);
    const meta = document.querySelector<HTMLMetaElement>('meta[name="apple-mobile-web-app-title"]');
    if (meta) meta.content = title;
  }, [role]);
}
