/**
 * The signed-in user's profile photo, shared by the Profile page and the app headers.
 * Uploading or removing a photo notifies every mounted copy so the header updates at once.
 */
import { useCallback, useEffect, useState } from 'react';
import { API_BASE } from '../services/api/client.ts';
import { useAuthStore } from '../stores/authStore.ts';

const listeners = new Set<() => void>();
function notifyAvatarChanged(): void {
  listeners.forEach((l) => l());
}

export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const AVATAR_ACCEPT = 'image/jpeg,image/png,image/webp';

export function useMyAvatar() {
  const accessToken = useAuthStore((s) => s.accessToken);
  const userId = useAuthStore((s) => s.user?.id);
  const [url, setUrl] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    try {
      const res = await fetch(`${API_BASE}/api/v1/profile/avatar?t=${Date.now()}`, {
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const next = res.ok ? URL.createObjectURL(await res.blob()) : null;
      setUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return next;
      });
    } catch {
      /* offline or no photo yet: keep initials */
    }
  }, [accessToken]);

  useEffect(() => {
    void load();
    listeners.add(load);
    return () => {
      listeners.delete(load);
    };
    // Reload when the signed-in user changes.
  }, [load, userId]);

  useEffect(() => () => {
    setUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  /** Uploads a JPG/PNG/WEBP up to 5 MB. Throws an Error with a user-facing code on failure. */
  const upload = useCallback(
    async (file: File) => {
      if (!accessToken) throw new Error('UNAUTHORIZED');
      if (!AVATAR_ACCEPT.split(',').includes(file.type)) throw new Error('UNSUPPORTED_IMAGE');
      if (file.size > AVATAR_MAX_BYTES) throw new Error('FILE_TOO_LARGE');
      const fd = new FormData();
      fd.append('file', file);
      const res = await fetch(`${API_BASE}/api/v1/profile/avatar`, {
        method: 'POST',
        credentials: 'include',
        headers: { Authorization: `Bearer ${accessToken}` },
        body: fd,
      });
      if (!res.ok) throw new Error('UPLOAD_FAILED');
      notifyAvatarChanged();
    },
    [accessToken],
  );

  const remove = useCallback(async () => {
    if (!accessToken) throw new Error('UNAUTHORIZED');
    const res = await fetch(`${API_BASE}/api/v1/profile/avatar`, {
      method: 'DELETE',
      credentials: 'include',
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) throw new Error('REMOVE_FAILED');
    notifyAvatarChanged();
  }, [accessToken]);

  return { url, upload, remove };
}
