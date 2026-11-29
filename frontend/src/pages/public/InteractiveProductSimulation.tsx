import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  MessageSquareText,
  CalendarRange,
  Smartphone,
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  WifiOff,
  Download,
  Clock,
  Camera,
  ArrowRight,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.ts';

const SCENE_DURATION_MS = 5500;

export function InteractiveProductSimulation() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);
  const [demoSeconds, setDemoSeconds] = useState(2 * 3600 + 14 * 60 + 35);

  const scenes = [
    {
      id: 'sms',
      icon: MessageSquareText,
      label: isFr ? '1. SMS → Travail' : '1. SMS to Job',
      caption: isFr
        ? 'Collez un SMS client : le moteur local extrait les champs pour validation humaine.'
        : 'Paste a client SMS: the local rule engine extracts structured fields for one-click confirmation.',
    },
    {
      id: 'dispatch',
      icon: CalendarRange,
      label: isFr ? '2. Répartition' : '2. Dispatch Board',
      caption: isFr
        ? 'Assignez vos camions avec détection instantanée des conflits et blocage garage.'
        : 'Assign trucks on a live timeline with instant conflict checks and garage safety locks.',
    },
    {
      id: 'driver',
      icon: Smartphone,
      label: isFr ? '3. Mobile Chauffeur' : '3. Driver PWA',
      caption: isFr
        ? 'Chronomètre en direct, gros boutons 64px et capture photo même hors ligne.'
        : 'Live shift timer, oversized 64px outdoor buttons, and ticket photo upload even offline.',
    },
    {
      id: 'verify',
      icon: FileCheck2,
      label: isFr ? '4. Billets & Excel' : '4. Verify & Export',
      caption: isFr
        ? 'Comparez le billet numérisé et les heures enregistrées, puis exportez en Excel.'
        : 'Compare the scanned ticket beside recorded hours, approve, and download ExcelJS reports.',
    },
  ];

  // Auto-play timer + smooth progress bar
  useEffect(() => {
    if (!playing) return;
    const tick = 50;
    const timer = window.setInterval(() => {
      setProgress((prev) => {
        const next = prev + (tick / SCENE_DURATION_MS) * 100;
        if (next >= 100) {
          setScene((s) => (s + 1) % scenes.length);
          return 0;
        }
        return next;
      });
    }, tick);
    return () => window.clearInterval(timer);
  }, [playing, scenes.length]);

  // Live ticking timer for Scene 3
  useEffect(() => {
    const t = window.setInterval(() => setDemoSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, []);

  const fmtTimer = (sec: number) => {
    const h = String(Math.floor(sec / 3600)).padStart(2, '0');
    const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  function jumpTo(idx: number) {
    setScene(idx);
    setProgress(0);
  }

  return (
    <section id="simulation" className="scroll-mt-24 bg-[#F8FAFC] text-[#0F172A] py-16 sm:py-20 px-4 sm:px-6 border-b border-slate-200">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-[#0F172A]">
              {isFr ? 'Voyez DP FleetCore en action' : 'Watch How DP FleetCore Works'}
            </h2>
            <p className="text-xs sm:text-sm text-zinc-600 max-w-2xl">
              {isFr
                ? 'Un aperçu complet : de la demande client jusqu’aux feuilles de temps et aux rapports.'
                : 'Follow a real trucking workflow from dispatch to driver delivery, billing, and weekly payroll.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-zinc-700 text-white text-xs font-semibold cursor-pointer transition"
            >
              {playing ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {playing ? (isFr ? 'Pause' : 'Pause') : (isFr ? 'Lire' : 'Play')}
            </button>
            <button
              type="button"
              onClick={() => {
                jumpTo(0);
                setPlaying(true);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-700 text-xs font-medium cursor-pointer transition"
              title={isFr ? 'Recommencer' : 'Replay'}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{isFr ? 'Rejouer' : 'Replay'}</span>
            </button>
          </div>
        </div>

        {/* Video-style Player Frame */}
        <div className="rounded-3xl border border-zinc-200 bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)] overflow-hidden">
          {/* Top Player Chrome + Step Tabs */}
          <div className="bg-zinc-50 border-b border-zinc-200 px-4 sm:px-5 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-300" />
              <span className="ml-2 text-[11px] font-semibold text-slate-600 hidden md:inline">
                DP FleetCore
              </span>
            </div>

            <div className="flex flex-wrap gap-1">
              {scenes.map((s, idx) => {
                const active = idx === scene;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => jumpTo(idx)}
                    className={`relative px-3 py-1.5 rounded-full text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      active ? 'bg-[#2563EB] text-white' : 'text-zinc-600 hover:bg-zinc-200/70'
                    }`}
                  >
                    <s.icon className="h-3.5 w-3.5" />
                    <span>{s.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Animated Progress Bar */}
          <div className="h-1 bg-zinc-100 w-full overflow-hidden">
            <div
              className="h-full bg-zinc-700 transition-[width] duration-75 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Stage Area */}
          <div className="p-5 sm:p-8 min-h-[340px] flex flex-col justify-between bg-gradient-to-b from-white to-zinc-50/70">
            <AnimatePresence mode="wait">
              {scene === 0 && (
                <motion.div
                  key="scene-sms"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.35 }}
                  className="grid md:grid-cols-12 gap-5 items-center"
                >
                  <div className="md:col-span-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                      {isFr ? 'SMS Client reçu' : 'Incoming Client SMS'}
                    </div>
                    <div className="rounded-xl bg-white border border-zinc-200 p-3.5 font-mono text-xs text-zinc-700 leading-relaxed">
                      DARCHE. LUNDI 30 NOV 2026 26-075 2x 3ESS HYBRIDE BOMBARDIER 400 BOUL. COTE-VERTU, DORVAL. CHARGEMENT DJL LAVAL 06H00 MG-20 À L’HEURE.
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      {isFr ? 'Prêt pour confirmation du répartiteur' : 'Ready for dispatcher confirmation'}
                    </div>
                  </div>

                  <div className="md:col-span-2 flex justify-center">
                    <motion.div
                      animate={{ x: [0, 5, 0] }}
                      transition={{ repeat: Infinity, duration: 1.5 }}
                      className="h-10 w-10 rounded-full bg-[#2563EB] text-white flex items-center justify-center shadow"
                    >
                      <ArrowRight className="h-4 w-4" />
                    </motion.div>
                  </div>

                  <div className="md:col-span-5 rounded-2xl border border-zinc-300 bg-white p-4 space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-900">
                        {isFr ? 'Brouillon de travail structuré' : 'Structured Job Draft'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                        {isFr ? 'Confiance 96%' : '96% Confidence'}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {[
                        { k: isFr ? 'Client' : 'Client', v: 'Darche' },
                        { k: isFr ? 'Équipement' : 'Equipment', v: '2x 3-Axle Hybrid' },
                        { k: isFr ? 'Chargement' : 'Pickup', v: 'DJL Laval · 06:00' },
                        { k: isFr ? 'Matériau' : 'Material', v: 'MG-20 (Hourly)' },
                      ].map((row, idx) => (
                        <motion.div
                          key={row.k}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.15 + idx * 0.1 }}
                          className="rounded-lg bg-zinc-50 border border-zinc-200 px-2.5 py-2"
                        >
                          <div className="text-[10px] text-zinc-500">{row.k}</div>
                          <div className="font-semibold text-zinc-800">{row.v}</div>
                        </motion.div>
                      ))}
                    </div>
                    <div className="rounded-xl bg-[#2563EB] text-white text-center py-2 text-xs font-semibold">
                      {isFr ? '✓ Confirmé par le répartiteur' : '✓ Confirmed by Dispatcher'}
                    </div>
                  </div>
                </motion.div>
              )}

              {scene === 1 && (
                <motion.div
                  key="scene-dispatch"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.35 }}
                  className="space-y-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-bold text-zinc-900">
                      {isFr ? 'Tableau de répartition · Lignes camions' : 'Dispatch Planboard · Truck Lanes'}
                    </div>
                    <div className="flex gap-2 text-[11px]">
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-medium">
                        {isFr ? 'Assigné' : 'Assigned'}
                      </span>
                      <span className="px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200 font-medium">
                        {isFr ? 'Garage bloqué' : 'Garage Hold'}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <motion.div
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.1 }}
                      className="rounded-2xl border border-zinc-200 bg-white p-3.5 grid sm:grid-cols-12 gap-3 items-center"
                    >
                      <div className="sm:col-span-3">
                        <div className="font-bold text-xs text-zinc-900">T-101 · 3-Axle Hybrid</div>
                        <div className="text-[11px] text-zinc-500">Jean-Luc Gagnon</div>
                      </div>
                      <div className="sm:col-span-9">
                        <div className="rounded-xl bg-[#2563EB] text-white px-4 py-2.5 flex items-center justify-between text-xs">
                          <span className="font-semibold">JOB #26-075 · Darche → Bombardier Dorval</span>
                          <span className="font-mono text-[11px] text-zinc-300">06:00 – 14:30</span>
                        </div>
                      </div>
                    </motion.div>

                    <motion.div
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.25 }}
                      className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 grid sm:grid-cols-12 gap-3 items-center"
                    >
                      <div className="sm:col-span-3">
                        <div className="font-bold text-xs text-zinc-900">T-102 · 12-Wheeler</div>
                        <div className="text-[11px] text-amber-700 font-medium">{isFr ? 'Au garage' : 'In Maintenance'}</div>
                      </div>
                      <div className="sm:col-span-9 flex items-center gap-2 text-xs text-amber-800 font-medium">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {isFr
                            ? 'Protection active : libération superviseur requise avant toute nouvelle assignation.'
                            : 'Safety safeguard active: explicit garage supervisor release required before dispatch.'}
                        </span>
                      </div>
                    </motion.div>
                  </div>
                </motion.div>
              )}

              {scene === 2 && (
                <motion.div
                  key="scene-driver"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.35 }}
                  className="grid md:grid-cols-12 gap-6 items-center"
                >
                  {/* Mobile Phone Mockup */}
                  <div className="md:col-span-5 mx-auto w-full max-w-[270px] rounded-[28px] border-4 border-zinc-700 bg-white p-4 shadow-lg space-y-3">
                    <div className="flex items-center justify-between text-[10px] text-zinc-500">
                      <span className="font-semibold text-zinc-800">DP FLEETCORE DRIVER</span>
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-700 font-medium">
                        <WifiOff className="h-3 w-3" /> {isFr ? 'Hors ligne prêt' : 'Offline Ready'}
                      </span>
                    </div>
                    <div className="rounded-2xl bg-[#2563EB] text-white p-3.5 text-center space-y-1">
                      <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                        {isFr ? 'Temps travaillé en cours' : 'Active Shift Timer'}
                      </div>
                      <div className="text-2xl font-mono font-bold tracking-wider">{fmtTimer(demoSeconds)}</div>
                      <div className="text-[11px] text-zinc-300">Darche · DJL Laval → Dorval</div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div className="rounded-xl border border-zinc-200 bg-zinc-50 py-3 text-center text-xs font-bold text-zinc-800">
                        {isFr ? 'Pause' : 'Break'}
                      </div>
                      <div className="rounded-xl bg-emerald-600 text-white py-3 text-center text-xs font-bold">
                        {isFr ? 'Terminer' : 'Finish'}
                      </div>
                    </div>
                    <div className="rounded-xl border border-dashed border-zinc-300 py-2 px-3 flex items-center justify-center gap-1.5 text-[11px] text-zinc-600 font-medium">
                      <Camera className="h-3.5 w-3.5" /> {isFr ? 'Photo billet signée ajoutée' : 'Signed ticket photo attached'}
                    </div>
                  </div>

                  {/* Driver Highlights */}
                  <div className="md:col-span-7 space-y-3">
                    <h3 className="text-base font-bold text-zinc-900">
                      {isFr ? 'Conçu pour la cabine, même sans réseau' : 'Built for the Cab, Even Without Cell Signal'}
                    </h3>
                    <div className="space-y-2.5 text-xs text-zinc-600">
                      {[
                        { icon: Clock, text: isFr ? 'Enregistrement exact à la seconde (UTC, nuitées, pauses)' : 'Second-accurate UTC timestamps with overnight & break support' },
                        { icon: WifiOff, text: isFr ? 'File hors ligne IndexedDB (Dexie) synchronisée dès le retour du signal' : 'IndexedDB offline queue syncs automatically when connectivity returns' },
                        { icon: Camera, text: isFr ? 'Téléversement instantané des billets signés et reçus de carburant' : 'Direct camera upload for signed paper tickets and fuel receipts' },
                      ].map((item) => (
                        <div key={item.text} className="flex items-start gap-2.5 rounded-xl bg-white border border-zinc-200 p-3">
                          <item.icon className="h-4 w-4 text-zinc-700 shrink-0 mt-0.5" />
                          <span>{item.text}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}

              {scene === 3 && (
                <motion.div
                  key="scene-verify"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.35 }}
                  className="grid md:grid-cols-2 gap-5 items-center"
                >
                  <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5">
                    <div className="flex items-center justify-between text-xs font-semibold text-zinc-700">
                      <span>{isFr ? 'Billet papier numérisé' : 'Scanned Paper Ticket'}</span>
                      <span className="font-mono text-[11px] text-zinc-500">TKT-2026-0417</span>
                    </div>
                    <div className="rounded-xl bg-white border border-zinc-200 p-4 space-y-2 text-xs">
                      <div className="flex justify-between border-b border-zinc-100 pb-1.5">
                        <span className="text-zinc-500">Client</span>
                        <span className="font-semibold text-zinc-800">Darche Inc.</span>
                      </div>
                      <div className="flex justify-between border-b border-zinc-100 pb-1.5">
                        <span className="text-zinc-500">{isFr ? 'Heures billet' : 'Ticket Hours'}</span>
                        <span className="font-mono font-semibold text-zinc-800">8.50 h</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-zinc-500">{isFr ? 'Heures chauffeur app' : 'Driver App Hours'}</span>
                        <span className="font-mono font-semibold text-emerald-700">8.50 h (Match)</span>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3.5 shadow-sm">
                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {isFr ? 'Vérifié & prêt à facturer' : 'Verified & Ready for Billing'}
                    </div>
                    <p className="text-xs text-zinc-600 leading-relaxed">
                      {isFr
                        ? 'Chaque billet vérifié alimente directement la feuille de temps hebdomadaire et les exports ExcelJS protégés.'
                        : 'Each verified ticket flows directly into locked weekly timesheets and formula-guarded ExcelJS exports.'}
                    </p>
                    <div className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2563EB] text-white text-xs font-semibold">
                      <Download className="h-3.5 w-3.5" />
                      {isFr ? 'Exporter en Excel (.xlsx)' : 'Download Excel Report (.xlsx)'}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Bottom Caption Bar */}
            <div className="mt-6 pt-4 border-t border-zinc-200 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
              <span>{scenes[scene]?.caption}</span>
              <span className="font-mono text-[11px] text-zinc-400">
                {scene + 1} / {scenes.length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
