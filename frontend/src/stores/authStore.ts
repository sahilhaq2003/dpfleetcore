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

function loadStored(): { accessToken: string | null; user: AuthUser | null } {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return { accessToken: null, user: null };
    return JSON.parse(raw) as { accessToken: string | null; user: AuthUser | null };
  } catch {
    return { accessToken: null, user: null };
  }
}

interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  locale: 'fr-CA' | 'en-CA';
  dark: boolean;
  fontScale: FontScale;
  setSession: (accessToken: string, user: AuthUser) => void;
  updateActiveCompany: (accessToken: string, activeCompany: ActiveCompany) => void;
  clearSession: () => void;
  setLocale: (locale: 'fr-CA' | 'en-CA') => void;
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
  user: initial.user,
  locale: initialLocale,
  dark: false,
  fontScale: initialFontScale,
  setSession: (accessToken, user) => {
    const resolvedLocale = user.locale ?? loadStoredLocale() ?? 'en-CA';
    const nextUser: AuthUser = { ...user, locale: resolvedLocale };
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ accessToken, user: nextUser }));
    } catch {
      /* ignore */
    }
    saveStoredLocale(resolvedLocale);
    set({ accessToken, user: nextUser, locale: resolvedLocale });
  },
  updateActiveCompany: (accessToken, activeCompany) =>
    set((s) => {
      if (!s.user) return s;
      const nextUser: AuthUser = { ...s.user, activeCompany, companyRole: activeCompany.roleKey };
      try {
        sessionStorage.setItem(STORAGE_KEY, JSON.stringify({ accessToken, user: nextUser }));
      } catch {
        /* ignore */
      }
      return { accessToken, user: nextUser };
    }),
  clearSession: () => {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      /* ignore */
    }
    set({ accessToken: null, user: null });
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
