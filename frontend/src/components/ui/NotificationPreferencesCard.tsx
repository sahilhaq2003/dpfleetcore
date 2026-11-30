import { useEffect, useState } from 'react';
import { Bell, BellOff, Mail, Send, Smartphone, CheckCircle2, AlertCircle } from 'lucide-react';
import { apiFetch } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { isWebPushSupported, subscribeToWebPush, unsubscribeFromWebPush } from '../../utils/pushNotifications.ts';

interface NotificationPrefsState {
  notifyPush: boolean;
  notifyEmail: boolean;
  deviceCount: number;
}

interface NotificationPreferencesCardProps {
  variant?: 'admin' | 'driver';
}

export function NotificationPreferencesCard({ variant = 'admin' }: NotificationPreferencesCardProps) {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [prefs, setPrefs] = useState<NotificationPrefsState>({ notifyPush: true, notifyEmail: true, deviceCount: 0 });
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    setLoading(true);
    void apiFetch<NotificationPrefsState>('/api/v1/notifications/preferences', { token: accessToken })
      .then((res) => {
        setPrefs(res);
        // Silently keep this device registered if user has Push ON and already granted OS permission
        if (res.notifyPush && isWebPushSupported() && Notification.permission === 'granted' && res.deviceCount === 0) {
          void subscribeToWebPush(accessToken).then((subRes) => {
            if (subRes.ok && subRes.deviceCount !== undefined) {
              setPrefs((p) => ({ ...p, deviceCount: subRes.deviceCount ?? p.deviceCount }));
            }
          });
        }
      })
      .catch(() => undefined)
      .finally(() => setLoading(false));
  }, [accessToken]);

  async function togglePush() {
    if (!accessToken || busyKey) return;
    setBusyKey('push');
    setStatusMsg(null);
    const nextVal = !prefs.notifyPush;
    try {
      if (nextVal) {
        const sub = await subscribeToWebPush(accessToken);
        if (!sub.ok) {
          if (sub.reason === 'denied') {
            setStatusMsg({
              kind: 'err',
              text: isFr
                ? 'Permission refusée par le navigateur. Activez les notifications dans les réglages de votre appareil.'
                : 'Notification permission was denied. Enable notifications in your browser or phone settings.',
            });
            return;
          }
          if (sub.reason === 'unsupported') {
            // Still save preference ON for in-app alerts, with iPhone Home Screen tip
            const updated = await apiFetch<NotificationPrefsState>('/api/v1/notifications/preferences', {
              method: 'PATCH',
              token: accessToken,
              body: JSON.stringify({ notifyPush: true }),
            });
            setPrefs(updated);
            setStatusMsg({
              kind: 'ok',
              text: isFr
                ? 'Alertes activées. Sur iPhone, ajoutez l’app à l’écran d’accueil pour recevoir les alertes écran éteint.'
                : 'Alerts turned ON. On iPhone, Add to Home Screen to receive lock-screen push notifications.',
            });
            return;
          }
        }
        const updated = await apiFetch<NotificationPrefsState>('/api/v1/notifications/preferences', {
          method: 'PATCH',
          token: accessToken,
          body: JSON.stringify({ notifyPush: true }),
        });
        setPrefs({ ...updated, deviceCount: sub.deviceCount ?? updated.deviceCount });
        setStatusMsg({
          kind: 'ok',
          text: isFr
            ? 'Notifications push activées (fonctionne même écran éteint).'
            : 'Push notifications turned ON (delivers even when screen is off).',
        });
      } else {
        await unsubscribeFromWebPush(accessToken);
        const updated = await apiFetch<NotificationPrefsState>('/api/v1/notifications/preferences', {
          method: 'PATCH',
          token: accessToken,
          body: JSON.stringify({ notifyPush: false }),
        });
        setPrefs(updated);
        setStatusMsg({
          kind: 'ok',
          text: isFr ? 'Notifications push désactivées.' : 'Push notifications turned OFF.',
        });
      }
    } finally {
      setBusyKey(null);
    }
  }

  async function toggleEmail() {
    if (!accessToken || busyKey) return;
    setBusyKey('email');
    setStatusMsg(null);
    const nextVal = !prefs.notifyEmail;
    try {
      const updated = await apiFetch<NotificationPrefsState>('/api/v1/notifications/preferences', {
        method: 'PATCH',
        token: accessToken,
        body: JSON.stringify({ notifyEmail: nextVal }),
      });
      setPrefs(updated);
      setStatusMsg({
        kind: 'ok',
        text: nextVal
          ? isFr ? 'Alertes courriel activées.' : 'Email alerts turned ON.'
          : isFr ? 'Alertes courriel désactivées.' : 'Email alerts turned OFF.',
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function sendTestPush() {
    if (!accessToken || busyKey) return;
    setBusyKey('test');
    setStatusMsg(null);
    try {
      if (isWebPushSupported()) {
        await subscribeToWebPush(accessToken);
      }
      await apiFetch('/api/v1/notifications/push/test', { method: 'POST', token: accessToken });
      setStatusMsg({
        kind: 'ok',
        text: isFr
          ? 'Notification test envoyée ! Vérifiez votre barre de notifications.'
          : 'Test push sent! Check your notification tray (works on lock screen too).',
      });
    } catch {
      setStatusMsg({ kind: 'err', text: isFr ? 'Échec de l’envoi du test.' : 'Failed to send test push.' });
    } finally {
      setBusyKey(null);
    }
  }

  const isDriver = variant === 'driver';

  return (
    <div
      className={
        isDriver
          ? 'rounded-3xl border border-zinc-200 bg-white p-5 space-y-3.5 shadow-sm'
          : 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5 space-y-4 text-xs shadow-2xs'
      }
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">
            {prefs.notifyPush ? <Bell className="h-4 w-4" /> : <BellOff className="h-4 w-4 text-zinc-400" />}
          </div>
          <div>
            <h2 className="text-sm font-bold text-[var(--text)]">
              {isFr ? 'Paramètres de notifications' : 'Notification Settings'}
            </h2>
            <p className="text-[11px] text-[var(--text-muted)]">
              {isFr
                ? 'Activez ou désactivez les alertes mobiles (même écran éteint) et courriel.'
                : 'Turn mobile push alerts (works with screen off) and email alerts ON or OFF.'}
            </p>
          </div>
        </div>
        {prefs.notifyPush && (
          <button
            type="button"
            disabled={busyKey !== null || loading}
            onClick={() => void sendTestPush()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--border)] hover:bg-[var(--bg)] text-[11px] font-semibold cursor-pointer disabled:opacity-50 shrink-0"
          >
            <Send className="h-3 w-3 text-[#2563EB]" />
            <span>{busyKey === 'test' ? '…' : isFr ? 'Tester' : 'Test Push'}</span>
          </button>
        )}
      </div>

      {/* Toggle 1: Background & Screen-Off Push Notifications */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/40 p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Smartphone className="h-4 w-4 text-[#2563EB] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text)]">
              {isFr ? 'Notifications Push (Écran éteint)' : 'Push Notifications (Screen-Off Alerts)'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
              {isFr
                ? 'Recevez les nouveaux travaux, mises à jour et alertes SOS même quand votre téléphone est verrouillé.'
                : 'Receive trip assignments, updates, and SOS alerts even when your phone screen is locked.'}
            </div>
            {prefs.notifyPush && prefs.deviceCount > 0 && (
              <div className="text-[10px] font-semibold text-emerald-600 mt-1">
                {isFr
                  ? `${prefs.deviceCount} appareil(s) enregistré(s) pour le push en arrière-plan`
                  : `${prefs.deviceCount} device(s) active for background push`}
              </div>
            )}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.notifyPush}
          disabled={loading || busyKey !== null}
          onClick={() => void togglePush()}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
            prefs.notifyPush ? 'bg-[#2563EB]' : 'bg-zinc-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              prefs.notifyPush ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {/* Toggle 2: Email Notifications */}
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--bg)]/40 p-3.5 flex items-center justify-between gap-3">
        <div className="flex items-start gap-2.5 min-w-0">
          <Mail className="h-4 w-4 text-[#F59E0B] shrink-0 mt-0.5" />
          <div className="min-w-0">
            <div className="text-xs font-bold text-[var(--text)]">
              {isFr ? 'Alertes par courriel' : 'Email Notifications'}
            </div>
            <div className="text-[11px] text-[var(--text-muted)] leading-snug mt-0.5">
              {isFr
                ? 'Recevez les alertes importantes par courriel depuis info@dpfleetcore.com.'
                : 'Receive important operational and account alerts from info@dpfleetcore.com.'}
            </div>
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={prefs.notifyEmail}
          disabled={loading || busyKey !== null}
          onClick={() => void toggleEmail()}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
            prefs.notifyEmail ? 'bg-[#2563EB]' : 'bg-zinc-300'
          }`}
        >
          <span
            className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
              prefs.notifyEmail ? 'translate-x-6' : 'translate-x-1'
            }`}
          />
        </button>
      </div>

      {statusMsg && (
        <div
          className={`rounded-xl px-3 py-2 text-[11px] font-medium flex items-center gap-1.5 ${
            statusMsg.kind === 'ok'
              ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
              : 'bg-red-50 border border-red-200 text-red-700'
          }`}
        >
          {statusMsg.kind === 'ok' ? (
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
          ) : (
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-600" />
          )}
          <span>{statusMsg.text}</span>
        </div>
      )}
    </div>
  );
}
