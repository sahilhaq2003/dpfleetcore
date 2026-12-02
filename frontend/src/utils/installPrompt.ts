import { useSyncExternalStore } from 'react';

/**
 * One-tap PWA install (Chrome, Edge, Samsung Internet… on Android and desktop).
 *
 * The browser fires `beforeinstallprompt` once, early in the page load — usually while the driver
 * is still on /login. It must therefore be captured at app start-up (see main.tsx), not when the
 * driver screen mounts, or the Install button falls back to manual steps.
 *
 * iOS Safari has no install API: adding to the Home Screen is always done from the Share menu.
 */
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function initInstallPromptCapture(): void {
  if (typeof window === 'undefined') return;
  installed =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // keep the event so our own Install button can show the native dialog
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener('appinstalled', () => {
    deferred = null;
    installed = true;
    emit();
  });
}

/** Shows the browser's native "Install app" dialog. */
export async function promptInstall(): Promise<'accepted' | 'dismissed' | 'unavailable'> {
  const event = deferred;
  if (!event) return 'unavailable';
  deferred = null; // an event can only be prompted once; the browser fires a new one if needed
  emit();
  await event.prompt();
  const { outcome } = await event.userChoice;
  if (outcome === 'accepted') {
    installed = true;
    emit();
  }
  return outcome;
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useInstallPrompt(): { canInstall: boolean; installed: boolean } {
  const canInstall = useSyncExternalStore(subscribe, () => deferred !== null, () => false);
  const isInstalled = useSyncExternalStore(subscribe, () => installed, () => false);
  return { canInstall, installed: isInstalled };
}
