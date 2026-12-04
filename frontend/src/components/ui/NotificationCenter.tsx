import { appConfirm } from './AppDialog';
import {
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type PointerEvent as ReactPointerEvent,
  type TouchEvent as ReactTouchEvent,
} from 'react';
import { useNavigate } from 'react-router';
import {
  Bell,
  BellRing,
  CheckCheck,
  Megaphone,
  Send,
  Trash2,
  X,
  AlertTriangle,
  CheckCircle2,
  Loader2,
} from 'lucide-react';
import { apiFetch } from '../../services/api/client.ts';
import { useLiveRefresh } from '../../hooks/useLiveRefresh.ts';
import { useAuthStore } from '../../stores/authStore.ts';
import { subscribeToWebPush } from '../../utils/pushNotifications.ts';

export interface NotificationActionItem {
  id: string;
  label: string;
  kind: 'navigate' | 'api';
  to?: string;
  method?: 'POST' | 'PATCH';
  endpoint?: string;
  body?: Record<string, unknown>;
  tone?: 'primary' | 'success' | 'danger' | 'neutral';
}

export interface NotificationRow {
  id: string;
  companyId: string | null;
  eventType: string;
  entityType: string;
  entityId: string;
  payload: {
    title?: string;
    body?: string;
    priority?: 'low' | 'normal' | 'high' | 'urgent';
    category?: string;
    actions?: NotificationActionItem[];
    jobNumber?: string;
    from?: string;
    to?: string;
    note?: string | null;
  };
  readAt: string | null;
  createdAt: string;
  deliveries?: Array<{ channel: string; status: string; sentAt: string | null }>;
}

function formatTimeAgo(iso: string, isFr: boolean): string {
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 60) return isFr ? `il y a ${sec}s` : `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return isFr ? `il y a ${min} min` : `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return isFr ? `il y a ${hr} h` : `${hr}h ago`;
  return iso.slice(0, 10);
}

async function showBrowserNotification(title: string, body: string, url = '/', tag?: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      await reg.showNotification(title, {
        body,
        icon: '/icons/icon-192.png',
        badge: '/icons/icon-192.png',
        ...(tag ? { tag } : {}),
        data: { url },
      });
      return;
    }
    new Notification(title, { body, icon: '/icons/icon-192.png', ...(tag ? { tag } : {}) });
  } catch {
    /* ignore unsupported browser notification errors */
  }
}

async function hasActiveWebPushSubscription(): Promise<boolean> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return false;
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    return Boolean(sub);
  } catch {
    return false;
  }
}

export function NotificationCenter({
  open,
  onClose,
  canAnnounce = false,
  onUnreadChange,
  onActionComplete,
}: {
  open: boolean;
  onClose: () => void;
  canAnnounce?: boolean;
  onUnreadChange?: (count: number) => void;
  onActionComplete?: () => void;
}) {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const navigate = useNavigate();

  const [items, setItems] = useState<NotificationRow[]>([]);
  const [filter, setFilter] = useState<'all' | 'unread' | 'urgent'>('all');
  const [busyActionId, setBusyActionId] = useState<string | null>(null);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annMsg, setAnnMsg] = useState('');
  const [annPriority, setAnnPriority] = useState<'normal' | 'high' | 'urgent'>('normal');
  const [annSending, setAnnSending] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [pushPerm, setPushPerm] = useState<NotificationPermission>(
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'denied',
  );
  const seenIdsRef = useRef<Set<string>>(new Set());
  const initializedRef = useRef(false);

  // Enter/exit animation: keep the drawer mounted while it animates out.
  const [mounted, setMounted] = useState(open);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    if (open) {
      setMounted(true);
      let raf2 = 0;
      const raf1 = requestAnimationFrame(() => {
        raf2 = requestAnimationFrame(() => setShown(true));
      });
      return () => {
        cancelAnimationFrame(raf1);
        cancelAnimationFrame(raf2);
      };
    }
    setShown(false);
    const t = window.setTimeout(() => setMounted(false), 320);
    return () => window.clearTimeout(t);
  }, [open]);

  async function loadNotifications() {
    if (!accessToken) return;
    try {
      const res = await apiFetch<{ items: NotificationRow[]; unreadCount: number }>('/api/v1/notifications', {
        token: accessToken,
      });
      setItems(res.items);
      onUnreadChange?.(res.unreadCount);

      if (!initializedRef.current) {
        res.items.forEach((n) => seenIdsRef.current.add(n.id));
        initializedRef.current = true;
      } else {
        // If true background Web Push is active, the Service Worker already delivered the OS notification.
        // Never re-fire it when polling or returning to the app!
        const webPushActive = await hasActiveWebPushSubscription();
        const nowMs = Date.now();
        for (const n of res.items) {
          if (!seenIdsRef.current.has(n.id)) {
            seenIdsRef.current.add(n.id);
            const ageMs = nowMs - new Date(n.createdAt).getTime();
            if (!webPushActive && !n.readAt && ageMs < 30_000) {
              const title = n.payload.title || n.eventType.replace(/_/g, ' ');
              const body = n.payload.body || (n.payload.jobNumber ? `${n.payload.jobNumber} → ${n.payload.to ?? ''}` : '');
              void showBrowserNotification(title, body, '/', `notif:${n.id}`);
            }
          }
        }
      }
    } catch {
      /* ignore transient fetch errors */
    }
  }

  useEffect(() => {
    void loadNotifications();
  }, [accessToken]);

  useEffect(() => {
    if (open) void loadNotifications();
  }, [open]);

  useLiveRefresh(loadNotifications, 10_000, Boolean(accessToken));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  async function markRead(id: string) {
    if (!accessToken) return;
    await apiFetch(`/api/v1/notifications/${id}/read`, { method: 'POST', token: accessToken }).catch(() => undefined);
    await loadNotifications();
  }

  async function markAllRead() {
    if (!accessToken) return;
    await apiFetch('/api/v1/notifications/read-all', { method: 'POST', token: accessToken }).catch(() => undefined);
    await loadNotifications();
  }

  async function dismissNotification(id: string) {
    setItems((prev) => {
      const next = prev.filter((item) => item.id !== id);
      onUnreadChange?.(next.filter((item) => !item.readAt).length);
      return next;
    });
    if (!accessToken) return;
    await apiFetch(`/api/v1/notifications/${id}`, { method: 'DELETE', token: accessToken }).catch(() => undefined);
  }

  async function clearAllNotifications() {
    if (!accessToken || items.length === 0) return;
    if (!(await appConfirm({ title: 'Clear all notifications?', message: 'All notifications will be removed.', tone: 'danger', confirmLabel: 'Clear all' }))) return;
    setItems([]);
    onUnreadChange?.(0);
    await apiFetch('/api/v1/notifications', { method: 'DELETE', token: accessToken }).catch(() => undefined);
  }

  async function runAction(n: NotificationRow, action: NotificationActionItem) {
    if (!accessToken) return;
    if (action.kind === 'navigate' && action.to) {
      void markRead(n.id);
      onClose();
      navigate(action.to);
      return;
    }
    if (action.kind === 'api' && action.endpoint) {
      setBusyActionId(`${n.id}:${action.id}`);
      setFeedback(null);
      try {
        await apiFetch(action.endpoint, {
          method: action.method ?? 'POST',
          token: accessToken,
          body: JSON.stringify(action.body ?? {}),
        });
        await markRead(n.id);
        setFeedback(isFr ? `Action exécutée : ${action.label}` : `Completed: ${action.label}`);
        onActionComplete?.();
      } catch {
        setFeedback(isFr ? 'Impossible d’exécuter cette action (peut-être déjà traitée).' : 'Action could not be applied (may already be updated).');
      } finally {
        setBusyActionId(null);
      }
    }
  }

  async function requestPushPermission() {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (accessToken) {
      const sub = await subscribeToWebPush(accessToken);
      setPushPerm(Notification.permission);
      if (sub.ok) {
        void showBrowserNotification('DP FleetCore Notifications Enabled', 'Background & screen-off fleet alerts are now active.');
        return;
      }
    }
    const perm = await Notification.requestPermission();
    setPushPerm(perm);
    if (perm === 'granted') {
      void showBrowserNotification('DP FleetCore Notifications Enabled', 'You will now receive real-time fleet and dispatch alerts.');
    }
  }

  async function sendAnnouncement(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !annTitle.trim() || !annMsg.trim()) return;
    setAnnSending(true);
    setFeedback(null);
    try {
      const res = await apiFetch<{ recipients: number }>('/api/v1/notifications/announce', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ title: annTitle.trim(), message: annMsg.trim(), priority: annPriority }),
      });
      setAnnTitle('');
      setAnnMsg('');
      setAnnounceOpen(false);
      setFeedback(isFr ? `Annonce envoyée à ${res.recipients} chauffeur(s).` : `Announcement sent to ${res.recipients} driver(s).`);
    } catch {
      setFeedback(isFr ? 'Erreur lors de l’envoi.' : 'Failed to send announcement.');
    } finally {
      setAnnSending(false);
    }
  }

  if (!mounted) return null;

  const visibleItems = items.filter((n) => {
    if (filter === 'unread') return !n.readAt;
    if (filter === 'urgent') return n.payload.priority === 'urgent' || n.payload.priority === 'high';
    return true;
  });

  const priorityStripe = (p?: string) => {
    if (p === 'urgent') return 'border-l-4 border-l-red-600 bg-red-50/40 dark:bg-red-950/20';
    if (p === 'high') return 'border-l-4 border-l-amber-500';
    return 'border-l-4 border-l-[#2563EB]';
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex justify-end transition-[background-color,backdrop-filter] duration-300 ease-out ${
        shown ? 'bg-slate-950/50 backdrop-blur-[2px]' : 'bg-slate-950/0 backdrop-blur-0 pointer-events-none'
      }`}
      onClick={onClose}
    >
      <div
        className={`w-full max-w-md h-full bg-[var(--surface)] border-l border-[var(--border)] shadow-2xl flex flex-col pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] will-change-transform transition-[transform,opacity] duration-300 motion-reduce:transition-none ${
          shown ? 'translate-x-0 opacity-100' : 'translate-x-full opacity-60'
        }`}
        style={{ transitionTimingFunction: shown ? 'cubic-bezier(0.22, 1, 0.36, 1)' : 'cubic-bezier(0.4, 0, 1, 1)' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 py-3.5 border-b border-[var(--border)] flex items-center justify-between gap-2 bg-[var(--bg)]/50">
          <div className="flex items-center gap-2">
            <Bell className="h-4.5 w-4.5 text-[#2563EB]" />
            <h2 className="text-sm font-bold">{isFr ? 'Centre de notifications' : 'Notifications'}</h2>
          </div>
          <div className="flex items-center gap-1.5">
            {pushPerm !== 'granted' && typeof window !== 'undefined' && 'Notification' in window && (
              <button
                type="button"
                onClick={() => void requestPushPermission()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#2563EB]/10 text-[#2563EB] text-[11px] font-semibold cursor-pointer hover:bg-[#2563EB]/20"
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>{isFr ? 'Activer Push' : 'Enable Push'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => void markAllRead()}
              title={isFr ? 'Tout marquer comme lu' : 'Mark all read'}
              className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] text-[var(--text-muted)] cursor-pointer"
            >
              <CheckCheck className="h-4 w-4" />
            </button>
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => void clearAllNotifications()}
                title={isFr ? 'Tout supprimer' : 'Clear all'}
                className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-red-50 hover:text-red-600 hover:border-red-200 text-[var(--text-muted)] cursor-pointer transition-colors"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Filter Tabs & Optional Announcement Composer */}
        <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-1">
            {(['all', 'unread', 'urgent'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFilter(f)}
                className={`px-2.5 py-1 rounded-lg font-semibold cursor-pointer ${
                  filter === f ? 'bg-[#0F172A] text-white' : 'text-[var(--text-muted)] hover:bg-[var(--bg)]'
                }`}
              >
                {f === 'all' ? (isFr ? 'Tous' : 'All') : f === 'unread' ? (isFr ? 'Non lus' : 'Unread') : isFr ? 'Prioritaires' : 'Priority'}
              </button>
            ))}
          </div>
          {canAnnounce && (
            <button
              type="button"
              onClick={() => setAnnounceOpen((v) => !v)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] font-semibold text-[11px] cursor-pointer"
            >
              <Megaphone className="h-3.5 w-3.5 text-[#F59E0B]" />
              <span>{isFr ? 'Annonce' : 'Announce'}</span>
            </button>
          )}
        </div>

        {announceOpen && canAnnounce && (
          <form onSubmit={sendAnnouncement} className="p-3.5 border-b border-[var(--border)] bg-[var(--bg)]/60 space-y-2 text-xs">
            <div className="font-bold">{isFr ? 'Envoyer une annonce aux chauffeurs' : 'Broadcast Announcement to Drivers'}</div>
            <input
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              placeholder={isFr ? 'Titre de l’annonce…' : 'Announcement title…'}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
            />
            <textarea
              required
              rows={2}
              value={annMsg}
              onChange={(e) => setAnnMsg(e.target.value)}
              placeholder={isFr ? 'Message opérationnel…' : 'Operational message…'}
              className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1.5"
            />
            <div className="flex items-center justify-between gap-2">
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'high' | 'urgent')}
                className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"
              >
                <option value="normal">Normal</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
              <button
                type="submit"
                disabled={annSending}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#2563EB] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>{annSending ? '…' : isFr ? 'Envoyer' : 'Send'}</span>
              </button>
            </div>
          </form>
        )}

        {feedback && (
          <div className="mx-4 mt-3 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-800 flex items-center gap-1.5">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            <span>{feedback}</span>
          </div>
        )}

        {/* List */}
        <div className="flex-1 overflow-y-auto overflow-x-hidden p-3.5 space-y-2.5 text-xs">
          {visibleItems.map((n, i) => (
            <div
              key={n.id}
              className="transition-[transform,opacity] duration-300 ease-out motion-reduce:transition-none"
              style={{
                transitionDelay: shown ? `${80 + Math.min(i, 8) * 40}ms` : '0ms',
                transform: shown ? 'translateY(0)' : 'translateY(10px)',
                opacity: shown ? 1 : 0,
              }}
            >
            <SwipeableNotificationCard
              item={n}
              isFr={isFr}
              busyActionId={busyActionId}
              priorityStripe={priorityStripe(n.payload.priority)}
              onMarkRead={() => void markRead(n.id)}
              onRunAction={(a) => void runAction(n, a)}
              onDismiss={() => void dismissNotification(n.id)}
            />
            </div>
          ))}
          {visibleItems.length === 0 && (
            <div className="py-16 text-center text-[var(--text-muted)] space-y-2">
              <Bell className="h-8 w-8 mx-auto opacity-30" />
              <div>{isFr ? 'Aucune notification.' : 'No notifications yet.'}</div>
            </div>
          )}
        </div>

        {/* Footer retention & gesture hint */}
        <div className="px-4 py-2 border-t border-[var(--border)] bg-[var(--bg)]/50 text-[10px] text-[var(--text-muted)] flex items-center justify-between gap-2">
          <span>{isFr ? 'Glissez à gauche pour supprimer' : 'Swipe left to remove'}</span>
          <span>{isFr ? 'Suppression auto après 7 jours' : 'Auto-removes after 7 days'}</span>
        </div>
      </div>
    </div>
  );
}

interface SwipeableNotificationCardProps {
  item: NotificationRow;
  isFr: boolean;
  busyActionId: string | null;
  priorityStripe: string;
  onMarkRead: () => void;
  onRunAction: (a: NotificationActionItem) => void;
  onDismiss: () => void;
}

function SwipeableNotificationCard({
  item: n,
  isFr,
  busyActionId,
  priorityStripe,
  onMarkRead,
  onRunAction,
  onDismiss,
}: SwipeableNotificationCardProps) {
  const [offsetX, setOffsetX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [removing, setRemoving] = useState(false);
  const startRef = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null);
  const dismissedRef = useRef(false);

  const SWIPE_THRESHOLD = 84;

  function triggerRemove() {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    setDragging(false);
    setRemoving(true);
    setOffsetX(-420);
    window.setTimeout(() => {
      onDismiss();
    }, 240);
  }

  function handleTouchStart(e: ReactTouchEvent<HTMLDivElement>) {
    if (removing || e.touches.length !== 1) return;
    const t = e.touches[0];
    if (!t) return;
    startRef.current = { x: t.clientX, y: t.clientY, locked: null };
  }

  function handleTouchMove(e: ReactTouchEvent<HTMLDivElement>) {
    if (!startRef.current || removing) return;
    const t = e.touches[0];
    if (!t) return;
    const dx = t.clientX - startRef.current.x;
    const dy = t.clientY - startRef.current.y;
    if (!startRef.current.locked) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      startRef.current.locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    }
    if (startRef.current.locked !== 'h') return;
    setDragging(true);
    // Allow smooth left slide with gentle resistance on slight right pull
    const nextX = dx < 0 ? Math.max(dx, -220) : Math.min(dx * 0.15, 16);
    setOffsetX(nextX);
  }

  function handleTouchEnd() {
    if (!startRef.current) return;
    startRef.current = null;
    if (offsetX <= -SWIPE_THRESHOLD) {
      triggerRemove();
    } else {
      setDragging(false);
      setOffsetX(0);
    }
  }

  function handlePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    // Only handle mouse drag on desktop (touch uses native touch handlers above)
    if (e.pointerType !== 'mouse' || e.button !== 0 || removing) return;
    if ((e.target as HTMLElement).closest('button')) return;
    startRef.current = { x: e.clientX, y: e.clientY, locked: null };
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function handlePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || !startRef.current || removing) return;
    const dx = e.clientX - startRef.current.x;
    const dy = e.clientY - startRef.current.y;
    if (!startRef.current.locked) {
      if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
      startRef.current.locked = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v';
    }
    if (startRef.current.locked !== 'h') return;
    setDragging(true);
    const nextX = dx < 0 ? Math.max(dx, -220) : Math.min(dx * 0.15, 14);
    setOffsetX(nextX);
  }

  function handlePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType !== 'mouse' || !startRef.current) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    startRef.current = null;
    if (offsetX <= -SWIPE_THRESHOLD) {
      triggerRemove();
    } else {
      setDragging(false);
      setOffsetX(0);
    }
  }

  const title = n.payload.title || n.eventType.replace(/_/g, ' ');
  const body =
    n.payload.body ||
    (n.payload.jobNumber ? `${n.payload.jobNumber}: ${n.payload.from ?? ''} → ${n.payload.to ?? ''}` : '');
  const isUnread = !n.readAt;
  const swipeProgress = Math.min(1, Math.abs(Math.min(0, offsetX)) / SWIPE_THRESHOLD);

  return (
    <div
      className={`relative overflow-hidden rounded-xl transition-all duration-200 ${
        removing ? 'max-h-0 opacity-0 !my-0 scale-[0.98]' : 'max-h-[420px] opacity-100'
      }`}
    >
      {/* Crimson slide-to-remove backdrop */}
      <div
        className="absolute inset-0 rounded-xl bg-gradient-to-l from-red-600 to-rose-500 flex items-center justify-end pr-4 text-white select-none pointer-events-none"
        style={{ opacity: offsetX < -4 || removing ? Math.max(0.35, swipeProgress) : 0 }}
      >
        <div
          className="flex items-center gap-1.5 font-semibold text-[11px] transition-transform"
          style={{ transform: `scale(${0.85 + swipeProgress * 0.2})` }}
        >
          <Trash2 className="h-4 w-4" />
          <span>{isFr ? 'Supprimer' : 'Remove'}</span>
        </div>
      </div>

      {/* Foreground swipeable card */}
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onClick={() => {
          if (Math.abs(offsetX) > 4 || removing) return;
          if (isUnread) onMarkRead();
        }}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: dragging ? 'none' : 'transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
          touchAction: 'pan-y',
        }}
        className={`group relative rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2 select-none ${priorityStripe} ${
          isUnread ? 'shadow-xs' : 'opacity-80'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="font-bold text-[var(--text)] flex items-center gap-1.5 min-w-0">
            {n.payload.priority === 'urgent' && <AlertTriangle className="h-3.5 w-3.5 text-red-600 shrink-0" />}
            <span className="truncate">{title}</span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <span className="font-mono text-[10px] text-[var(--text-muted)]">
              {formatTimeAgo(n.createdAt, isFr)}
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                triggerRemove();
              }}
              title={isFr ? 'Supprimer la notification' : 'Remove notification'}
              aria-label={isFr ? 'Supprimer la notification' : 'Remove notification'}
              className="p-1 -mr-1 rounded-md text-[var(--text-muted)] opacity-60 sm:opacity-0 sm:group-hover:opacity-100 hover:opacity-100 hover:bg-red-50 hover:text-red-600 transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
        {body && <p className="text-[11px] text-[var(--text-muted)] leading-relaxed">{body}</p>}
        {n.payload.actions && n.payload.actions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 pt-1" onClick={(e) => e.stopPropagation()}>
            {n.payload.actions.map((a) => {
              const isBusy = busyActionId === `${n.id}:${a.id}`;
              return (
                <button
                  key={a.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => onRunAction(a)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                    a.tone === 'danger'
                      ? 'bg-red-600 text-white'
                      : a.tone === 'success'
                        ? 'bg-emerald-600 text-white'
                        : a.tone === 'neutral'
                          ? 'border border-[var(--border)] bg-[var(--surface)]'
                          : 'bg-[#2563EB] text-white'
                  }`}
                >
                  {isBusy && <Loader2 className="h-3 w-3 animate-spin" />}
                  <span>{a.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
