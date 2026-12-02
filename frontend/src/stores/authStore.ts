import { create } from 'zustand';
import type { Role } from '../shared/rbac/permissions.ts';
import type { Ability, VeloceRole } from '../shared/rbac/abilities.ts';

export interface ActiveCompany {
  id: string;
  slug: string;
  legalName: string;
  tradingName: string | null;
  status: string;
  roleKey: string;
}

export interface CompanyMembershipInfo {
  membershipId: string;
  companyId: string;
  slug: string;
  legalName: string;
  tradingName: string | null;
  roleKey: string;
  status: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
  displayName: string;
  isPlatformAdmin?: boolean;
  /** True while the user still has an administrator-issued password (new driver logins). */
  mustChangePassword?: boolean;
  roles: Role[];
  role: VeloceRole;
  abilities: Ability[];
  companyRole?: string | null;
  driverId: string | null;
  locale: 'fr-CA' | 'en-CA';
  timeZone: string;
  theme: 'light' | 'dark' | 'system';
  activeCompany?: ActiveCompany | null;
  memberships?: CompanyMembershipInfo[];
}

const STORAGE_KEY = 'veloce_fleet_session';
const DRIVER_PERSIST_KEY = 'veloce_fleet_driver_session';
const LOCALE_STORAGE_KEY = 'veloce_fleet_locale';
const FONT_SCALE_STORAGE_KEY = 'veloce_fleet_font_scale';

export type FontScale = 'sm' | 'md' | 'lg' | 'xl' | '2xl';

export const FONT_SCALE_ORDER: readonly FontScale[] = ['sm', 'md', 'lg', 'xl', '2xl'] as const;

export const FONT_SCALE_META: Record<FontScale, { px: string; pct: string }> = {
  sm: { px: '14px', pct: '90%' },
  md: { px: '16px', pct: '100%' },
  lg: { px: '18px', pct: '112%' },
  xl: { px: '20.5px', pct: '128%' },
  '2xl': { px: '23px', pct: '144%' },
};

function loadStoredFontScale(): FontScale {
  try {
    const val = localStorage.getItem(FONT_SCALE_STORAGE_KEY);
    if (val === 'sm' || val === 'md' || val === 'lg' || val === 'xl' || val === '2xl') return val;
    return 'md';
  } catch {
    return 'md';
  }
}

function applyFontScale(scale: FontScale): void {
  try {
    localStorage.setItem(FONT_SCALE_STORAGE_KEY, scale);
  } catch {
    /* ignore */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.style.fontSize = FONT_SCALE_META[scale].px;
  }
}

function loadStoredLocale(): 'fr-CA' | 'en-CA' | null {
  try {
    const val = localStorage.getItem(LOCALE_STORAGE_KEY);
    if (val === 'en-CA' || val === 'fr-CA') return val;
    return null;
  } catch {
    return null;
  }
}

function saveStoredLocale(locale: 'fr-CA' | 'en-CA'): void {
  try {
    localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    /* ignore */
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale;
  }
}

function loadStored(): { accessToken: string | null; refreshToken: string | null; user: AuthUser | null } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY) || localStorage.getItem(DRIVER_PERSIST_KEY);
    if (!raw) return { accessToken: null, refreshToken: null, user: null };
    const parsed = JSON.parse(raw) as { accessToken?: string | null; refreshToken?: string | null; user?: AuthUser | null };
    return {
      accessToken: parsed.accessToken ?? null,
      refreshToken: parsed.refreshToken ?? null,
      user: parsed.user ?? null,
    };
  } catch {
    return { accessToken: null, refreshToken: null, user: null };
  }
}

interface AuthState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  locale: 'fr-CA' | 'en-CA';
  currency: string;
  dark: boolean;
  fontScale: FontScale;
  setSession: (accessToken: string, user: AuthUser, refreshToken?: string | null) => void;
  updateActiveCompany: (accessToken: string, activeCompany: ActiveCompany) => void;
  clearSession: () => void;
  setLocale: (locale: 'fr-CA' | 'en-CA') => void;
  setCurrency: (currency: string) => void;
  setFontScale: (scale: FontScale) => void;
  toggleDark: () => void;
}

const initial = loadStored();
const initialLocale: 'fr-CA' | 'en-CA' = initial.user?.locale ?? loadStoredLocale() ?? 'en-CA';
const initialFontScale: FontScale = loadStoredFontScale();
if (typeof document !== 'undefined') {
  document.documentElement.lang = initialLocale;
  document.documentElement.style.fontSize = FONT_SCALE_META[initialFontScale].px;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  accessToken: initial.accessToken,
  refreshToken: initial.refreshToken,
  user: initial.user,
  locale: initialLocale,
  currency: 'CAD',
  dark: false,
  fontScale: initialFontScale,
  setSession: (accessToken, user, refreshToken) => {
    const resolvedLocale = user.locale ?? loadStoredLocale() ?? 'en-CA';
    const nextUser: AuthUser = { ...user, locale: resolvedLocale };
    const nextRefresh = refreshToken !== undefined ? refreshToken : get().refreshToken;
    const payload = JSON.stringify({ accessToken, refreshToken: nextRefresh, user: nextUser });
    try {
      sessionStorage.setItem(STORAGE_KEY, payload);
      // Persist driver sessions across mobile PWA restarts until explicit Sign Out
      if (nextUser.role === 'driver') {
        localStorage.setItem(DRIVER_PERSIST_KEY, payload);
      } else {
        localStorage.removeItem(DRIVER_PERSIST_KEY);
      }
    } catch {
      /* ignore */
    }
    saveStoredLocale(resolvedLocale);
    set({ accessToken, refreshToken: nextRefresh, user: nextUser, locale: resolvedLocale });
  },
  updateActiveCompany: (accessToken, activeCompany) =>
    set((s) => {
      if (!s.user) return s;
      const nextUser: AuthUser = { ...s.user, activeCompany, companyRole: activeCompany.roleKey };
      const payload = JSON.stringify({ accessToken, refreshToken: s.refreshToken, user: nextUser });
      try {
        sessionStorage.setItem(STORAGE_KEY, payload);
        if (nextUser.role === 'driver') {
          localStorage.setItem(DRIVER_PERSIST_KEY, payload);
        }
      } catch {
        /* ignore */
      }
      return { accessToken, user: nextUser };
    }),
  clearSession: () => {
    const prevRefresh = get().refreshToken;
    try {
      sessionStorage.removeItem(STORAGE_KEY);
      localStorage.removeItem(DRIVER_PERSIST_KEY);
    } catch {
      /* ignore */
    }
    // Revoke server session best-effort on explicit Sign Out
    try {
      const apiBase =
        (import.meta.env.VITE_API_BASE_URL as string | undefined) ||
        (import.meta.env.VITE_API_URL as string | undefined) ||
        '';
      void fetch(`${apiBase}/api/v1/auth/logout`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(prevRefresh ? { refreshToken: prevRefresh } : {}),
      });
    } catch {
      /* ignore */
    }
    set({ accessToken: null, refreshToken: null, user: null });
  },
  setLocale: (locale) => {
    saveStoredLocale(locale);
    const { accessToken, user } = get();
    if (user && accessToken) {
      const nextUser: AuthUser = { ...user, locale };
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ accessToken, user: nextUser }));
      } catch {
        /* ignore */
      }
      set({ locale, user: nextUser });
      // Persist preference to MySQL so this user always sees their saved language across sessions
      const apiBase = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? 'http://localhost:5000';
      void fetch(`${apiBase}/api/v1/users/me/preferences`, {
        method: 'PATCH',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ locale }),
      }).catch(() => {
        /* non-blocking: localStorage still preserves preference */
      });
    } else {
      set({ locale });
    }
  },
  setCurrency: (currency) => set({ currency: (currency || 'CAD').toUpperCase() }),
  setFontScale: (fontScale) => {
    applyFontScale(fontScale);
    set({ fontScale });
  },
  toggleDark: () =>
    set((s) => {
      const next = !s.dark;
      document.documentElement.classList.toggle('dark', next);
      return { dark: next };
    }),
}));
