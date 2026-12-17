import { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.ts';

/** Holiday season window: Dec 1 – Jan 6 (local time). Decorations disappear on their own afterwards. */
export function isHolidaySeason(now = new Date()): boolean {
  const m = now.getMonth();
  const d = now.getDate();
  return m === 11 || (m === 0 && d <= 6);
}

/** Gentle CSS-only snowfall. Non-interactive, hidden for users who prefer reduced motion. */
export function Snowfall({ count = 42 }: { count?: number }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        id: i,
        left: Math.random() * 100,
        size: 3 + Math.random() * 5,
        duration: 9 + Math.random() * 12,
        delay: -Math.random() * 20,
        drift: (Math.random() - 0.5) * 80,
        opacity: 0.35 + Math.random() * 0.5,
      })),
    [count],
  );
  return (
    <div aria-hidden="true" className="xmas-snow pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {flakes.map((f) => (
        <span
          key={f.id}
          className="xmas-flake"
          style={{
            left: `${f.left}%`,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ['--xmas-drift' as string]: `${f.drift}px`,
          }}
        />
      ))}
    </div>
  );
}

/** Small Santa hat to sit on top of the logo mark. */
export function SantaHat({ className = '' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 32 24" className={`pointer-events-none ${className}`}>
      <path d="M3 19 C6 8, 14 2, 22 4 C26 5, 28 9, 29 13 L24 12 C22 9, 19 9, 17 11 L27 19 Z" fill="#DC2626" />
      <path d="M3 19 C6 8, 14 2, 22 4 C18 5, 12 10, 10 19 Z" fill="#B91C1C" />
      <rect x="1" y="17" width="27" height="6" rx="3" fill="#F8FAFC" />
      <circle cx="28.5" cy="14" r="3.2" fill="#F8FAFC" />
    </svg>
  );
}

/** Thin twinkling string of lights. */
export function HolidayLights({ bulbs = 28 }: { bulbs?: number }) {
  const colors = ['#EF4444', '#22C55E', '#FACC15', '#3B82F6', '#F472B6'];
  return (
    <div aria-hidden="true" className="pointer-events-none flex justify-between px-6 -mt-1">
      {Array.from({ length: bulbs }, (_, i) => (
        <span
          key={i}
          className="xmas-bulb"
          style={{
            background: colors[i % colors.length],
            color: colors[i % colors.length],
            animationDelay: `${(i % 5) * 0.35}s`,
            transform: `translateY(${i % 2 ? 3 : 0}px)`,
          }}
        />
      ))}
    </div>
  );
}

const NEW_YEAR = new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear();
const DISMISS_KEY = `dp-xmas-banner-dismissed-${NEW_YEAR}`;

/** Dismissible festive greeting pinned to the bottom of public pages. */
export function HolidayBanner() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [open, setOpen] = useState(() => {
    try {
      return localStorage.getItem(DISMISS_KEY) !== '1';
    } catch {
      return true;
    }
  });
  const dismiss = () => {
    setOpen(false);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      /* ignore */
    }
  };
  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ y: 40, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 40, opacity: 0 }}
          transition={{ delay: 0.8, duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
          className="fixed bottom-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-md -translate-x-1/2"
          role="status"
        >
          <div className="relative overflow-hidden rounded-2xl border border-white/15 bg-gradient-to-r from-[#7F1D1D] via-[#991B1B] to-[#14532D] px-4 py-3 pr-10 shadow-[0_12px_32px_rgba(0,0,0,0.45)]">
            <div className="flex items-center gap-3">
              <span className="text-2xl leading-none" aria-hidden="true">🎄</span>
              <div className="leading-tight">
                <div className="text-sm font-extrabold text-white">
                  {isFr ? 'Joyeuses fêtes de la part de DP FleetCore!' : 'Happy holidays from DP FleetCore!'}
                </div>
                <div className="text-xs text-red-100/85">
                  {isFr
                    ? `Merci de rouler avec nous — bonne route et bonne année ${NEW_YEAR}.`
                    : `Thanks for rolling with us — safe roads and a happy ${NEW_YEAR}.`}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={dismiss}
              aria-label={isFr ? 'Fermer' : 'Dismiss'}
              className="absolute right-2 top-2 rounded-full p-1 text-white/70 hover:bg-white/10 hover:text-white transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
