import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Play,
  Pause,
  RotateCcw,
  ClipboardList,
  CalendarRange,
  Smartphone,
  FileCheck2,
  CheckCircle2,
  AlertTriangle,
  Download,
  MapPin,
  Camera,
  ArrowRight,
  Navigation,
} from 'lucide-react';
import { useAuthStore } from '../../stores/authStore.ts';

const SCENE_DURATION_MS = 5500;

export function InteractiveProductSimulation() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [scene, setScene] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [progress, setProgress] = useState(0);

  const scenes = [
    {
      id: 'client-request',
      icon: ClipboardList,
      label: isFr ? '1. Demande → Travail' : '1. Client Request → Job',
      caption: isFr
        ? 'Le client soumet sa demande dans le portail isolé; le répartiteur la convertit en travail VF-YYYYMMDD-XXXXXX en un clic.'
        : 'Clients submit requests in their isolated portal; dispatchers review and convert to a VF-YYYYMMDD-XXXXXX job in one click.',
    },
    {
      id: 'dispatch',
      icon: CalendarRange,
      label: isFr ? '2. Répartition (11 états)' : '2. Dispatch Board',
      caption: isFr
        ? 'Assignation recherchable par chauffeur et véhicule, blocage automatique des conflits d’horaire et fenêtres d’entretien.'
        : 'Searchable driver & vehicle assignment with automatic schedule conflict checks and maintenance-window locks.',
    },
    {
      id: 'driver',
      icon: Smartphone,
      label: isFr ? '3. Portail Chauffeur' : '3. Driver Mobile PWA',
      caption: isFr
        ? 'Progression stricte en 5 étapes, navigation Google Maps, factures Job / Essence / Pont-Péage et feuille hebdomadaire.'
        : 'Strict 5-step job progression, Google Maps navigation, Job / Gas / Pont-Péage receipts, and weekly timesheets.',
    },
    {
      id: 'approve',
      icon: FileCheck2,
      label: isFr ? '4. Paie, Carte & CSV' : '4. Approvals & Reports',
      caption: isFr
        ? 'Approbation des factures, calcul exact (Fin − Début) − Pause, carte en direct et exports CSV sécurisés.'
        : 'Approve bills, finalize exact (End − Start) − Break timesheets, monitor the Live Map, and export CSV reports.',
    },
  ];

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
                ? 'Du portail client jusqu’au tableau de répartition, l’application mobile chauffeur, la paie hebdomadaire et les rapports.'
                : 'Follow the live DP FleetCore workflow from Client Portal request to 11-state dispatch, mobile driver delivery, bills, and weekly payroll.'}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold cursor-pointer transition"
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

        <div className="rounded-3xl border border-zinc-200 bg-white shadow-[0_18px_50px_rgba(15,23,42,0.08)] overflow-hidden">
          {/* Top Chrome + Step Tabs */}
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

          {/* Progress Bar */}
          <div className="h-1 bg-zinc-100 w-full overflow-hidden">
            <div
              className="h-full bg-[#2563EB] transition-[width] duration-75 ease-linear"
              style={{ width: `${progress}%` }}
            />
          </div>

          {/* Stage Area */}
          <div className="p-5 sm:p-8 min-h-[340px] flex flex-col justify-between bg-gradient-to-b from-white to-zinc-50/70">
            <AnimatePresence mode="wait">
              {scene === 0 && (
                <motion.div
                  key="scene-client-req"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.35 }}
                  className="grid md:grid-cols-12 gap-5 items-center"
                >
                  <div className="md:col-span-5 rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                        {isFr ? 'Portail Client Isolé' : 'Isolated Client Portal'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#2563EB] text-[10px] font-semibold">
                        NEW → REVIEWED
                      </span>
                    </div>
                    <div className="rounded-xl bg-white border border-zinc-200 p-3.5 space-y-1.5 text-xs text-zinc-700">
                      <div className="font-bold text-zinc-900">Roxboro Excavation · MG-20 Haul</div>
                      <div className="flex items-center gap-1 text-[11px] text-zinc-500">
                        <MapPin className="h-3 w-3" /> 400 Boul. Côte-Vertu, Dorval, QC
                      </div>
                      <div className="text-[11px] text-zinc-600">
                        {isFr ? 'Semi 3SS · À l’heure · 07:00 – 15:30' : 'Semi 3SS · By Hour · 07:00 – 15:30'}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-500">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                      {isFr ? 'Réponse du répartiteur visible en direct par le client' : 'Dispatcher response visible live in client history'}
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
                      <span className="text-xs font-bold text-zinc-900 font-mono">VF-20261129-000142</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold">
                        CONVERTED
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      {[
                        { k: isFr ? 'Type de travail' : 'Job Type', v: 'Excavation' },
                        { k: isFr ? 'Camion' : 'Truck Type', v: 'Semi 3SS' },
                        { k: isFr ? 'Facturation' : 'Billing', v: isFr ? 'À l’heure' : 'By Hour' },
                        { k: isFr ? 'Priorité' : 'Priority', v: isFr ? 'Haute' : 'High' },
                      ].map((row, idx) => (
                        <motion.div
                          key={row.k}
                          initial={{ opacity: 0, y: 6 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.12 + idx * 0.08 }}
                          className="rounded-lg bg-zinc-50 border border-zinc-200 px-2.5 py-2"
                        >
                          <div className="text-[10px] text-zinc-500">{row.k}</div>
                          <div className="font-semibold text-zinc-800">{row.v}</div>
                        </motion.div>
                      ))}
                    </div>
                    <div className="rounded-xl bg-[#2563EB] text-white text-center py-2 text-xs font-semibold">
                      {isFr ? '✓ Converti en travail en 1 clic' : '✓ Converted to Job in 1 Click'}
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
                      {isFr ? 'Tableau de répartition · Cycle 11 états' : 'Dispatch Board · 11-State Lifecycle'}
                    </div>
                    <div className="flex flex-wrap gap-1.5 text-[10px] font-semibold">
                      <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#2563EB] border border-blue-200">assigned</span>
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">working</span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">approved → closed</span>
                    </div>
                  </div>

                  <div className="space-y-3">
                    <motion.div
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.1 }}
                      className="rounded-2xl border border-zinc-200 bg-white p-3.5 grid sm:grid-cols-12 gap-3 items-center"
                    >
                      <div className="sm:col-span-4">
                        <div className="font-bold text-xs text-zinc-900">T-101 · Semi 3SS (LE49228)</div>
                        <div className="text-[11px] text-zinc-500">Jean-Luc Gagnon · {isFr ? 'Assigné' : 'Assigned'}</div>
                      </div>
                      <div className="sm:col-span-8">
                        <div className="rounded-xl bg-[#2563EB] text-white px-4 py-2.5 flex items-center justify-between text-xs">
                          <span className="font-semibold">VF-20261129-000142 · Roxboro · Dorval</span>
                          <span className="font-mono text-[11px] text-blue-100">07:00 – 15:30</span>
                        </div>
                      </div>
                    </motion.div>

                    <motion.div
                      initial={{ opacity: 0, x: -12 }}
                      animate={{ opacity: 1, x: 0 }}
                      transition={{ delay: 0.25 }}
                      className="rounded-2xl border border-amber-200 bg-amber-50/50 p-3.5 grid sm:grid-cols-12 gap-3 items-center"
                    >
                      <div className="sm:col-span-4">
                        <div className="font-bold text-xs text-zinc-900">T-103 · 12-Wheeler</div>
                        <div className="text-[11px] text-amber-700 font-medium">{isFr ? 'Fenêtre d’entretien active' : 'Maintenance Window Active'}</div>
                      </div>
                      <div className="sm:col-span-8 flex items-center gap-2 text-xs text-amber-900 font-medium">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <span>
                          {isFr
                            ? 'Protection serveur (409) : double assignation, véhicule en entretien et éditions concurrentes bloqués automatiquement.'
                            : 'Server safeguard (409): overlapping shifts, vehicles in maintenance windows, and stale concurrent edits are blocked automatically.'}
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
                  className="grid md:grid-cols-12 gap-5 items-center"
                >
                  <div className="md:col-span-6 rounded-2xl bg-[#0F172A] text-white p-5 space-y-4 shadow-lg">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[10px] font-mono text-blue-300">VF-20261129-000142</div>
                        <div className="font-bold text-sm">Roxboro · Excavation MG-20</div>
                      </div>
                      <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 border border-blue-400/40 text-blue-200 text-[10px] font-bold">
                        WORKING
                      </span>
                    </div>

                    {/* 5-step progress strip */}
                    <div className="grid grid-cols-5 gap-1 text-center">
                      {['Accept', 'En route', 'Arrived', 'Working', 'Done'].map((st, idx) => (
                        <div key={st} className="space-y-1">
                          <div className={`h-1.5 rounded-full ${idx < 4 ? 'bg-[#2563EB]' : 'bg-white/15'}`} />
                          <div className={`text-[9px] font-semibold ${idx < 4 ? 'text-blue-200' : 'text-slate-400'}`}>{st}</div>
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap gap-2 text-[11px]">
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 font-mono">Travel: 0.65h</span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 font-mono">Work: 5.50h</span>
                      <span className="px-2.5 py-1 rounded-lg bg-white/10 inline-flex items-center gap-1">
                        <Navigation className="h-3 w-3 text-[#60A5FA]" /> Google Maps
                      </span>
                    </div>

                    <div className="rounded-xl bg-[#2563EB] text-white text-center py-2.5 text-xs font-bold shadow">
                      {isFr ? '✓ Terminer le travail' : '✓ Complete Job'}
                    </div>
                  </div>

                  <div className="md:col-span-6 space-y-3">
                    <div className="rounded-2xl border border-zinc-200 bg-white p-4 space-y-2">
                      <div className="flex items-center gap-2 text-xs font-bold text-zinc-900">
                        <Camera className="h-4 w-4 text-[#2563EB]" />
                        {isFr ? 'Factures & reçus sur place (max 12 Mo)' : 'On-Site Bills & Private Receipts (12 MB max)'}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-[11px]">
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                          <div className="font-bold text-slate-900">Job Bill</div>
                          <div className="text-slate-500">By Hour / Ton</div>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                          <div className="font-bold text-slate-900">Gas Bill</div>
                          <div className="text-slate-500">SuperPass · L</div>
                        </div>
                        <div className="rounded-lg bg-slate-50 border border-slate-200 p-2">
                          <div className="font-bold text-slate-900">Other</div>
                          <div className="text-slate-500">Pont/Péage</div>
                        </div>
                      </div>
                    </div>
                    <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-3.5 text-xs text-emerald-900 font-medium">
                      {isFr
                        ? 'Feuille hebdomadaire : Total = (Fin − Début) − Pause, sans déduction cachée. Verrouillée après soumission.'
                        : 'Weekly Timesheet: exact Total = (End − Start) − Break with zero hidden deductions. Automatically locks after review.'}
                    </div>
                  </div>
                </motion.div>
              )}

              {scene === 3 && (
                <motion.div
                  key="scene-approve"
                  initial={{ opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -12 }}
                  transition={{ duration: 0.35 }}
                  className="grid md:grid-cols-12 gap-5 items-center"
                >
                  <div className="md:col-span-7 rounded-2xl border border-zinc-200 bg-white p-4 space-y-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-zinc-900">
                        {isFr ? 'Approbation Factures & Paie Hebdomadaire' : 'Bills Approval & Weekly Payroll Review'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[10px] font-bold">
                        APPROVED → PAID → CLOSED
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-xs">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                        <div className="text-[10px] text-slate-500">{isFr ? 'Heures exactes' : 'Exact Hours'}</div>
                        <div className="font-extrabold font-mono text-slate-900 mt-0.5">42.5 h</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                        <div className="text-[10px] text-slate-500">{isFr ? 'Carburant' : 'Gas Approved'}</div>
                        <div className="font-extrabold font-mono text-slate-900 mt-0.5">340.5 L</div>
                      </div>
                      <div className="rounded-xl bg-slate-50 border border-slate-200 p-2.5">
                        <div className="text-[10px] text-slate-500">{isFr ? 'Factures validées' : 'Approved Bills'}</div>
                        <div className="font-extrabold font-mono text-emerald-700 mt-0.5">\$1,485</div>
                      </div>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {isFr
                        ? 'Factures approuvées immuables — toute réouverture exige un Super Admin avec motif audité.'
                        : 'Approved bills are immutable — reopening requires a Super Admin audited override with typed reason.'}
                    </div>
                  </div>

                  <div className="md:col-span-5 space-y-3">
                    <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5">
                      <div className="text-xs font-bold text-zinc-900 flex items-center gap-1.5">
                        <Download className="h-4 w-4 text-[#2563EB]" />
                        {isFr ? 'Rapports, Carte en direct & CSV' : 'Reports, Live Map & CSV Exports'}
                      </div>
                      <p className="text-[11px] text-zinc-600 leading-relaxed">
                        {isFr
                          ? 'Filtrez par dates, visualisez les chantiers actifs sur la carte MapLibre et téléchargez les fichiers CSV Jobs & Factures.'
                          : 'Filter KPIs by date range, monitor active jobs & yard trucks on the MapLibre Live Map, and export formula-safe Jobs & Bills CSV.'}
                      </p>
                      <div className="flex gap-2">
                        <span className="px-2.5 py-1 rounded-lg bg-[#0F172A] text-white text-[10px] font-semibold">Jobs CSV</span>
                        <span className="px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-[10px] font-semibold">Bills CSV</span>
                        <span className="px-2.5 py-1 rounded-lg bg-white border border-zinc-300 text-zinc-700 text-[10px] font-semibold">Print</span>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Bottom Caption */}
            <div className="mt-6 pt-4 border-t border-zinc-200/80 flex items-center justify-between gap-4 text-xs text-zinc-600">
              <span>{scenes[scene]?.caption}</span>
              <span className="font-mono text-[11px] text-zinc-400 shrink-0">
                {scene + 1} / {scenes.length}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
