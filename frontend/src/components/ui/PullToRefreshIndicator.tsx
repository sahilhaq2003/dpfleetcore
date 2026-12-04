import { ArrowDown } from 'lucide-react';
import { LoadingDots } from './LoadingDots.tsx';

/** Round badge that slides down while pulling; arrow turns when ready, dots while refreshing. Mobile only. */
export function PullToRefreshIndicator({ pull, refreshing, ready, isFr }: { pull: number; refreshing: boolean; ready: boolean; isFr: boolean }) {
  if (pull <= 0 && !refreshing) return null;
  const y = refreshing ? 64 : pull;
  return (
    <div className="lg:hidden pointer-events-none fixed inset-x-0 top-0 z-40 flex justify-center" style={{ transform: `translateY(${Math.max(0, y - 20)}px)`, transition: pull === 0 || refreshing ? 'transform 220ms cubic-bezier(.22,1,.36,1)' : 'none' }}>
      <div className="mt-[env(safe-area-inset-top)] h-10 min-w-10 px-3 rounded-full bg-white dark:bg-slate-800 shadow-lg border border-black/5 flex items-center justify-center gap-1.5 text-[#2563EB]" style={{ opacity: Math.min(1, y / 40) }}>
        {refreshing ? (
          <LoadingDots />
        ) : (
          <>
            <ArrowDown className="h-4 w-4 transition-transform duration-200" style={{ transform: `rotate(${ready ? 180 : 0}deg)` }} />
            {ready && <span className="text-[11px] font-semibold">{isFr ? 'Relâchez' : 'Release'}</span>}
          </>
        )}
      </div>
    </div>
  );
}
