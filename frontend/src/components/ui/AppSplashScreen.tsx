import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Truck } from 'lucide-react';

/**
 * Minimal, clean 2-second DP FleetCore launch screen shown once per app open.
 */
export function AppSplashScreen() {
  const [visible, setVisible] = useState(() => {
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
    const t = window.setTimeout(() => setVisible(false), 2000);
    return () => window.clearTimeout(t);
  }, [visible]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.3, ease: 'easeOut' }}
          className="fixed inset-0 z-[9999] bg-[#0F172A] text-white flex flex-col items-center justify-center px-6 select-none"
          style={{
            paddingTop: 'env(safe-area-inset-top, 0px)',
            paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          }}
        >
          <div className="flex flex-col items-center space-y-5">
            <motion.div
              animate={{ y: [0, -3, 0] }}
              transition={{ repeat: Infinity, duration: 1.2, ease: 'easeInOut' }}
              className="h-16 w-16 rounded-2xl bg-[#1E293B] border border-white/15 shadow-lg flex items-center justify-center"
            >
              <Truck className="h-8 w-8 text-[#F59E0B]" />
            </motion.div>

            <div className="text-center space-y-1">
              <div className="text-xl font-extrabold tracking-[0.08em] text-white">
                DP <span className="text-[#F59E0B]">FLEETCORE</span>
              </div>
              <div className="text-[11px] text-slate-400 font-medium">
                Dulan Progiciel (Pvt) Ltd
              </div>
            </div>

            <div className="w-36 h-1 rounded-full bg-white/10 overflow-hidden">
              <motion.div
                initial={{ width: '0%' }}
                animate={{ width: '100%' }}
                transition={{ duration: 1.9, ease: 'easeInOut' }}
                className="h-full rounded-full bg-[#F59E0B]"
              />
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
