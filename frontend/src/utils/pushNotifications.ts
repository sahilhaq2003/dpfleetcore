import { apiFetch } from '../services/api/client.ts';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isWebPushSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window
  );
}

export async function subscribeToWebPush(accessToken: string): Promise<{ ok: boolean; reason?: string; deviceCount?: number }> {
  if (!isWebPushSupported()) {
    return { ok: false, reason: 'unsupported' };
  }
  const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (permission !== 'granted') {
    return { ok: false, reason: 'denied' };
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const { publicKey } = await apiFetch<{ publicKey: string }>('/api/v1/notifications/push/vapid-public-key', {
        token: accessToken,
      });
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
    }
    const json = subscription.toJSON();
    if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
      return { ok: false, reason: 'invalid_subscription' };
    }
    const res = await apiFetch<{ ok: boolean; deviceCount: number }>('/api/v1/notifications/push/subscribe', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({
        endpoint: json.endpoint,
        keys: {
          p256dh: json.keys.p256dh,
          auth: json.keys.auth,
        },
      }),
    });
    return { ok: true, deviceCount: res.deviceCount };
  } catch {
    return { ok: false, reason: 'subscribe_failed' };
  }
}

export async function unsubscribeFromWebPush(accessToken: string): Promise<void> {
  let endpoint: string | undefined;
  if (isWebPushSupported()) {
    try {
      const registration = await navigator.serviceWorker.ready;
      const sub = await registration.pushManager.getSubscription();
      if (sub) {
        endpoint = sub.endpoint;
        await sub.unsubscribe().catch(() => undefined);
      }
    } catch {
      /* ignore */
    }
  }
  await apiFetch('/api/v1/notifications/push/unsubscribe', {
    method: 'POST',
    token: accessToken,
    body: JSON.stringify({ endpoint, disableAll: !endpoint }),
  }).catch(() => undefined);
}
