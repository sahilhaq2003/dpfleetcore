import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { Loader2 } from 'lucide-react';
import { subscribeApiLoading } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';

/**
 * Subtle global loading bar + spinning icon whenever live content is loading.
 * Hidden inside the Driver Mobile App to keep the cab UI distraction-free.
 */
export function LiveLoadingIndicator() {
  const { pathname } = useLocation();
  const userRole = useAuthStore((s) => s.user?.role);
  const isDriverApp = userRole === 'driver' || pathname.endsWith('/driver') || pathname.includes('/driver/');
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (isDriverApp) {
      setVisible(false);
      return;
    }
    let hideTimer: number | null = null;
    return subscribeApiLoading((isLoading) => {
      if (isLoading) {
        if (hideTimer !== null) {
          window.clearTimeout(hideTimer);
          hideTimer = null;
        }
        setVisible(true);
      } else {
        hideTimer = window.setTimeout(() => {
          setVisible(false);
          hideTimer = null;
        }, 180);
      }
    });
  }, [isDriverApp]);

  if (isDriverApp || !visible) return null;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[70]" aria-live="polite" aria-label="Loading content">
      {/* Slim top progress bar */}
      <div className="h-[2.5px] w-full overflow-hidden bg-[#2563EB]/15">
        <div className="h-full w-1/3 animate-[dp-loading-slide_1.1s_ease-in-out_infinite] rounded-full bg-[#2563EB]" />
      </div>
      {/* Compact floating loading icon pill */}
      <div className="flex justify-center pt-[calc(env(safe-area-inset-top,0px)+8px)]">
        <div className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/90 bg-white/95 px-2.5 py-1 text-[11px] font-semibold text-slate-700 shadow-md backdrop-blur-xs dark:border-slate-700 dark:bg-slate-900/95 dark:text-slate-200">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-[#2563EB]" />
          <span>Loading…</span>
        </div>
      </div>
    </div>
  );
}
