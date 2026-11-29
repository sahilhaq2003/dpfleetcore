import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Truck } from 'lucide-react';

/**
 * Branded DP FleetCore splash / onboarding loader shown briefly on app launch
 * (especially crisp in standalone iOS / Android PWA mode).
 */
export function AppSplashScreen() {
  const [visible, setVisible] = useState(() => {
    // Show once per app launch session (always shows on fresh PWA open)
    try {
      if (sessionStorage.getItem('dp_splash_shown') === '1') return false;
      sessionStorage.setItem('dp_splash_shown', '1');
      return true;
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!visible) return;
    const t = window.setTimeout(() => setVisible(false), 1250);
    return () => window.clearTimeout(t);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0, scale: 1.02 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="fixed inset-0 z-[9999] bg-[#0F172A] text-white flex flex-col items-center justify-center px-6 select-none overflow-hidden"
          style={{
            paddingTop: 'env(safe-area-inset-top, 0px)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
            backgroundImage:
              'radial-gradient(60% 45% at 50% 35%, rgba(37,99,235,0.24), transparent 70%), radial-gradient(40% 35% at 50% 75%, rgba(245,158,11,0.12), transparent 70%)',
          }}
        >
          <div className="flex flex-col items-center space-y-6 max-w-xs w-full">
            {/* Animated Truck Emblem */}
            <div className="relative w-44 h-24 flex items-center justify-center">
              {/* Moving road track */}
              <div className="absolute bottom-2 inset-x-0 h-1 rounded-full bg-white/10 overflow-hidden">
                <motion.div
                  initial={{ x: '-100%' }}
                  animate={{ x: '220%' }}
                  transition={{ repeat: Infinity, duration: 1.15, ease: 'linear' }}
                  className="h-full w-1/2 rounded-full bg-gradient-to-r from-transparent via-[#F59E0B] to-transparent"
                />
              </div>

              {/* Speed lines behind truck */}
              <div className="absolute left-3 top-1/2 -translate-y-1/2 space-y-1.5">
                {[0, 1, 2].map((i) => (
                  <motion.div
                    key={i}
                    animate={{ opacity: [0.15, 0.85, 0.15], x: [0, -8, 0] }}
                    transition={{ repeat: Infinity, duration: 0.75, delay: i * 0.14 }}
                    className="h-0.5 rounded-full bg-[#60A5FA]"
                    style={{ width: i === 1 ? '22px' : '14px' }}
                  />
                ))}
              </div>

              {/* Gently bouncing truck icon */}
              <motion.div
                initial={{ x: -24, opacity: 0 }}
                animate={{ x: 0, opacity: 1, y: [0, -2.5, 0] }}
                transition={{
                  x: { duration: 0.45, ease: [0.22, 1, 0.36, 1] },
                  opacity: { duration: 0.35 },
                  y: { repeat: Infinity, duration: 0.6, ease: 'easeInOut' },
                }}
                className="h-16 w-16 rounded-2xl bg-[#2563EB] border border-white/20 shadow-[0_14px_34px_rgba(37,99,235,0.45)] flex items-center justify-center"
              >
                <Truck className="h-8 w-8 text-white" />
              </motion.div>
            </div>

            {/* Brand Wordmark */}
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15, duration: 0.35 }}
              className="text-center space-y-1.5"
            >
              <div className="text-2xl font-extrabold tracking-[0.08em] text-white">
                DP <span className="text-[#F59E0B]">FLEETCORE</span>
              </div>
              <div className="text-xs text-slate-300 font-medium">
                One Core. Total Control.
              </div>
              <div className="text-[10px] text-slate-400 tracking-wider uppercase pt-1">
                Dulan Progiciel (Pvt) Ltd
              </div>
            </motion.div>

            {/* Smooth loading progress bar */}
            <div className="w-40 h-1 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.15, ease: [0.22, 1, 0.36, 1] }}
                className="h-full rounded-full bg-gradient-to-r from-[#2563EB] to-[#F59E0B]"
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
