import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { apiFetch } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';

/** Three small dots bouncing in turn — the app's "working on it" indicator (sign in / sign out). */
export function LoadingDots({ className = '' }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-[3px] align-middle ${className}`} role="status" aria-label="Loading">
      <span className="dp-dot" />
      <span className="dp-dot" style={{ animationDelay: '0.15s' }} />
      <span className="dp-dot" style={{ animationDelay: '0.3s' }} />
    </span>
  );
}

/** Global "signing in / signing out" overlay state. */
const useAuthTransition = create<{ mode: 'in' | 'out' | null; set: (mode: 'in' | 'out' | null) => void }>((set) => ({
  mode: null,
  set: (mode) => set({ mode }),
}));

export function showAuthTransition(mode: 'in' | 'out' | null) {
  useAuthTransition.getState().set(mode);
}

const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms));

/**
 * Sign out with a short "Signing out…" overlay: tells the server (best effort), keeps the overlay
 * at least ~700 ms so it reads as a deliberate step, then clears the session.
 */
export async function signOut(token?: string | null) {
  showAuthTransition('out');
  const started = Date.now();
  if (token) await apiFetch('/api/v1/auth/logout', { method: 'POST', token }).catch(() => undefined);
  const left = 700 - (Date.now() - started);
  if (left > 0) await wait(left);
  useAuthStore.getState().clearSession();
  // Let the next screen render under the overlay before fading it out.
  window.setTimeout(() => showAuthTransition(null), 250);
}

/** Full-screen overlay shown while signing in or out. Mounted once in App. */
export function AuthTransitionOverlay() {
  const mode = useAuthTransition((s) => s.mode);
  const isFr = useAuthStore((s) => s.locale) === 'fr-CA';
  const [shown, setShown] = useState<'in' | 'out' | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (mode) {
      setShown(mode);
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
    const t = window.setTimeout(() => setShown(null), 250);
    return () => window.clearTimeout(t);
  }, [mode]);

  if (!shown) return null;
  const label = shown === 'out' ? (isFr ? 'Déconnexion' : 'Signing out') : (isFr ? 'Connexion' : 'Signing in');
  return (
    <div
      className={`fixed inset-0 z-[200] flex items-center justify-center bg-[var(--bg,#f8fafc)]/80 backdrop-blur-sm transition-opacity duration-200 ${visible ? 'opacity-100' : 'opacity-0'}`}
      aria-live="polite"
    >
      <div className={`flex flex-col items-center gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface,#fff)] px-8 py-6 shadow-xl transition-transform duration-200 ${visible ? 'scale-100' : 'scale-95'}`}>
        <LoadingDots className="text-[#2563EB] [&>.dp-dot]:h-2.5 [&>.dp-dot]:w-2.5" />
        <span className="text-sm font-semibold text-[var(--text,#0f172a)]">{label}</span>
      </div>
    </div>
  );
}
