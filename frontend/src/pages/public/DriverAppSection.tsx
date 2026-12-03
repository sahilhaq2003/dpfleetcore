import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowRight,
  Bell,
  Camera,
  Check,
  Clock,
  Copy,
  Download,
  Globe,
  Monitor,
  Navigation,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Truck,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import { promptInstall, useInstallPrompt } from '../../utils/installPrompt.ts';
import { browserLabel, detectBrowser, installSteps, type DeviceOS } from '../../utils/browserDetect.ts';

const FEATURES: Array<{ icon: LucideIcon; en: string; fr: string; descEn: string; descFr: string }> = [
  {
    icon: Navigation,
    en: 'Jobs and directions',
    fr: 'Travaux et itinéraires',
    descEn: 'Today’s jobs with client, site and times. Turn-by-turn directions in one tap.',
    descFr: 'Les travaux du jour avec client, chantier et heures. Itinéraire en un seul geste.',
  },
  {
    icon: Clock,
    en: 'Status and breaks',
    fr: 'Statut et pauses',
    descEn: 'On the way, Working, Done. Hours and breaks are timed automatically.',
    descFr: 'En route, Au travail, Terminé. Heures et pauses chronométrées automatiquement.',
  },
  {
    icon: Camera,
    en: 'Photo receipts',
    fr: 'Reçus en photo',
    descEn: 'Snap fuel, toll and job bills. Filed under the right job, no paper to hand in.',
    descFr: 'Carburant, péages et factures en photo. Classés au bon travail, sans papier.',
  },
  {
    icon: Bell,
    en: 'Instant notifications',
    fr: 'Notifications instantanées',
    descEn: 'New jobs and schedule changes arrive on the phone right away.',
    descFr: 'Nouveaux travaux et changements d’horaire reçus aussitôt.',
  },
  {
    icon: Truck,
    en: 'Weekly timesheet',
    fr: 'Feuille de temps',
    descEn: 'Built from the week’s jobs. Review and submit in seconds.',
    descFr: 'Créée à partir des travaux. Vérifiez et soumettez en quelques secondes.',
  },
  {
    icon: Globe,
    en: 'English and French',
    fr: 'Français et anglais',
    descEn: 'Each driver chooses their language, on any phone.',
    descFr: 'Chaque chauffeur choisit sa langue, sur n’importe quel téléphone.',
  },
];

/** Apple and Android marks drawn inline so the badges look like real store-style buttons. */
function AppleMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M16.37 12.6c-.02-2.2 1.8-3.26 1.88-3.31-1.02-1.5-2.62-1.7-3.19-1.72-1.36-.14-2.65.8-3.34.8-.69 0-1.75-.78-2.88-.76-1.48.02-2.85.86-3.61 2.19-1.54 2.67-.39 6.62 1.11 8.79.73 1.06 1.6 2.25 2.75 2.2 1.1-.04 1.52-.71 2.85-.71 1.33 0 1.71.71 2.88.69 1.19-.02 1.94-1.08 2.67-2.14.84-1.23 1.18-2.42 1.2-2.48-.03-.01-2.3-.88-2.32-3.5zM14.17 6.13c.61-.74 1.02-1.76.91-2.78-.88.04-1.94.59-2.57 1.32-.56.65-1.06 1.69-.92 2.69.98.08 1.97-.5 2.58-1.23z" />
    </svg>
  );
}

function AndroidMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
      <path d="M17.6 9.48l1.84-3.18a.38.38 0 00-.66-.38l-1.87 3.22A11.4 11.4 0 0012 8.1c-1.75 0-3.4.37-4.9 1.04L5.23 5.92a.38.38 0 00-.66.38L6.4 9.48A10.8 10.8 0 001 18h22a10.8 10.8 0 00-5.4-8.52zM7 15.25a1.25 1.25 0 110-2.5 1.25 1.25 0 010 2.5zm10 0a1.25 1.25 0 110-2.5 1.25 1.25 0 010 2.5z" />
    </svg>
  );
}

export function DriverAppSection({ isFr }: { isFr: boolean }) {
  const info = detectBrowser();
  const { canInstall, installed } = useInstallPrompt();
  const [installing, setInstalling] = useState(false);
  const [copied, setCopied] = useState(false);
  // On phones, open the guide for the visitor's own device; on desktop, let them pick.
  const [platform, setPlatform] = useState<Exclude<DeviceOS, 'desktop'>>(info.os === 'android' ? 'android' : 'ios');
  const [showSteps, setShowSteps] = useState(false);

  const loginUrl = typeof window !== 'undefined' ? `${window.location.origin}/login` : '/login';
  const loginHost = typeof window !== 'undefined' ? `${window.location.host}/login` : '/login';
  const onPhone = info.os !== 'desktop';

  // Steps for the visitor's real browser when they're on a phone; otherwise the default browser
  // of the platform they picked (Safari on iPhone, Chrome on Android).
  const guide = onPhone
    ? installSteps(info, isFr)
    : installSteps(
        platform === 'ios'
          ? { os: 'ios', browser: 'safari', browserName: 'Safari', label: 'Safari on iPhone' }
          : { os: 'android', browser: 'chrome', browserName: 'Chrome', label: 'Chrome on Android' },
        isFr,
      );
  const guideLabel = onPhone
    ? isFr ? browserLabel(info, true) : info.label
    : platform === 'ios'
      ? isFr ? 'Safari sur iPhone' : 'Safari on iPhone'
      : isFr ? 'Chrome sur Android' : 'Chrome on Android';

  async function handleInstall() {
    if (canInstall) {
      setInstalling(true);
      try {
        await promptInstall();
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowSteps(true);
    document.getElementById('driver-app-steps')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(loginUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: the link is still visible on screen */
    }
  }

  function choose(p: 'ios' | 'android') {
    setPlatform(p);
    setShowSteps(true);
  }

  const installLabel = installed
    ? isFr ? 'App déjà installée' : 'App installed'
    : canInstall
      ? isFr ? 'Installer l’app' : 'Install the app'
      : info.browser === 'in-app'
        ? isFr ? `Ouvrir dans ${info.os === 'ios' ? 'Safari' : 'Chrome'} pour installer` : `Open in ${info.os === 'ios' ? 'Safari' : 'Chrome'} to install`
        : info.os === 'ios'
          ? isFr ? 'Installer sur iPhone' : 'Install on iPhone'
          : info.os === 'android'
            ? isFr ? 'Installer sur Android' : 'Install on Android'
            : isFr ? 'Voir comment installer' : 'See how to install';

  const highlights: Array<{ icon: LucideIcon; en: string; fr: string }> = [
    { icon: Zap, en: 'Installs in under a minute', fr: 'S’installe en moins d’une minute' },
    { icon: RefreshCw, en: 'Always up to date', fr: 'Toujours à jour' },
    { icon: ShieldCheck, en: 'Secure company login', fr: 'Connexion sécurisée' },
  ];

  return (
    <section
      id="driver-app"
      className="relative scroll-mt-24 overflow-hidden bg-[#0B1220] text-white py-24 px-6 border-b border-white/10"
    >
      {/* Ambient glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            'radial-gradient(40% 50% at 85% 35%, rgba(96,165,250,0.16), transparent 70%), radial-gradient(35% 40% at 10% 90%, rgba(245,158,11,0.10), transparent 70%)',
        }}
      />

      <div className="relative max-w-6xl mx-auto space-y-16">
        <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-14 lg:gap-16 items-center">
          {/* Copy + download */}
          <div className="space-y-8">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-semibold text-zinc-300">
                <span className="relative flex h-2 w-2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                  <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
                </span>
                {isFr ? 'Application chauffeur · iPhone et Android' : 'Driver app · iPhone & Android'}
              </div>
              <h2 className="text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.08]">
                {isFr ? 'Tout le travail du chauffeur,' : 'Everything your drivers need,'}
                <span className="block bg-gradient-to-r from-[#60A5FA] to-[#F59E0B] bg-clip-text text-transparent">
                  {isFr ? 'dans sa poche.' : 'right in their pocket.'}
                </span>
              </h2>
              <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-xl">
                {isFr
                  ? 'Une vraie application sur l’écran d’accueil, installée directement depuis le navigateur. Aucun magasin d’applications, aucune mise à jour à gérer.'
                  : 'A real home-screen app, installed straight from the browser. No app store, and no updates to manage.'}
              </p>
            </div>

            {/* Store-style download badges */}
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <PlatformBadge
                  active={!onPhone ? platform === 'ios' && showSteps : info.os === 'ios'}
                  onClick={() => (info.os === 'ios' ? void handleInstall() : choose('ios'))}
                  icon={<AppleMark className="h-7 w-7" />}
                  top={isFr ? 'Installer sur' : 'Install on'}
                  bottom="iPhone & iPad"
                />
                <PlatformBadge
                  active={!onPhone ? platform === 'android' && showSteps : info.os === 'android'}
                  onClick={() => (info.os === 'android' ? void handleInstall() : choose('android'))}
                  icon={<AndroidMark className="h-7 w-7 text-[#3DDC84]" />}
                  top={isFr ? 'Installer sur' : 'Install on'}
                  bottom="Android"
                />
              </div>

              <div className="flex flex-col sm:flex-row gap-3">
                {(onPhone || canInstall) && (
                  <button
                    type="button"
                    disabled={installed || installing}
                    onClick={() => void handleInstall()}
                    className="group inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#F59E0B] text-[#0F172A] text-sm font-bold hover:bg-[#D97706] disabled:opacity-60 disabled:cursor-default cursor-pointer transition"
                  >
                    <Download className="h-4 w-4" />
                    {installing ? (isFr ? 'Installation…' : 'Installing…') : installLabel}
                  </button>
                )}
                <Link
                  to="/login"
                  className="group inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-white/15 bg-white/5 hover:bg-white/10 text-sm font-semibold transition"
                >
                  <Smartphone className="h-4 w-4" />
                  {isFr ? 'Ouvrir l’app chauffeur' : 'Open the driver app'}
                  <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </div>
            </div>

            {/* Send to drivers (desktop) */}
            {!onPhone && (
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 flex flex-col sm:flex-row sm:items-center gap-3 max-w-xl">
                <div className="h-10 w-10 shrink-0 rounded-xl bg-white/10 flex items-center justify-center">
                  <Monitor className="h-5 w-5 text-zinc-300" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-semibold">{isFr ? 'Vous êtes sur un ordinateur' : 'On a computer?'}</div>
                  <div className="text-xs text-zinc-400 truncate">
                    {isFr ? 'Envoyez ce lien à vos chauffeurs : ' : 'Send this link to your drivers: '}
                    <span className="font-mono text-zinc-200">{loginHost}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void copyLink()}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#0F172A] text-xs font-bold hover:bg-zinc-100 cursor-pointer transition shrink-0"
                >
                  {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? (isFr ? 'Copié' : 'Copied') : isFr ? 'Copier le lien' : 'Copy link'}
                </button>
              </div>
            )}

            {/* Install steps */}
            <AnimatePresence initial={false}>
              {showSteps && (
                <motion.div
                  id="driver-app-steps"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
                  className="overflow-hidden max-w-xl"
                >
                  <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                        {isFr ? `Installation · ${guideLabel}` : `Install · ${guideLabel}`}
                      </div>
                      {!onPhone && (
                        <div className="inline-flex rounded-lg bg-white/5 p-0.5 text-[11px] font-semibold">
                          {(['ios', 'android'] as const).map((p) => (
                            <button
                              key={p}
                              type="button"
                              onClick={() => setPlatform(p)}
                              className={`px-2.5 py-1 rounded-md cursor-pointer transition ${platform === p ? 'bg-white text-[#0F172A]' : 'text-zinc-400 hover:text-white'}`}
                            >
                              {p === 'ios' ? 'iPhone' : 'Android'}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <ol className="space-y-3">
                      {guide.steps.map((s, i) => (
                        <li key={s} className="flex gap-3 text-sm text-zinc-300">
                          <span className="h-6 w-6 shrink-0 rounded-full bg-gradient-to-br from-[#60A5FA] to-[#3B82F6] text-white text-[11px] font-bold flex items-center justify-center">
                            {i + 1}
                          </span>
                          <span className="pt-0.5">{s}</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-zinc-400">
              {highlights.map((h) => (
                <span key={h.en} className="inline-flex items-center gap-1.5">
                  <h.icon className="h-3.5 w-3.5 text-[#60A5FA]" />
                  {isFr ? h.fr : h.en}
                </span>
              ))}
            </div>
            <p className="text-xs text-zinc-500 max-w-xl">
              {isFr
                ? 'Les comptes chauffeurs sont créés par l’administrateur de votre entreprise. Chaque chauffeur reçoit ses identifiants par courriel.'
                : 'Driver accounts are created by your company administrator. Each driver receives their login details by email.'}
            </p>
          </div>

          <PhonePreview isFr={isFr} />
        </div>

        {/* Feature grid */}
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-px rounded-2xl overflow-hidden border border-white/10 bg-white/10">
          {FEATURES.map((f, i) => (
            <motion.div
              key={f.en}
              initial={{ opacity: 0, y: 12 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.35, delay: (i % 3) * 0.05 }}
              className="group bg-[#0B1220] p-6 space-y-3 hover:bg-[#101a2e] transition-colors"
            >
              <div className="h-9 w-9 rounded-lg border border-white/10 bg-white/5 flex items-center justify-center group-hover:border-[#60A5FA]/50 transition-colors">
                <f.icon className="h-4 w-4 text-[#60A5FA]" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-semibold">{isFr ? f.fr : f.en}</div>
                <p className="text-xs text-zinc-400 leading-relaxed">{isFr ? f.descFr : f.descEn}</p>
              </div>
            </motion.div>
          ))}
        </div>
      </div>
    </section>
  );
}

function PlatformBadge({
  active,
  onClick,
  icon,
  top,
  bottom,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  top: string;
  bottom: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex items-center gap-3 rounded-xl border px-4 py-2.5 text-left cursor-pointer transition hover:-translate-y-0.5 ${
        active ? 'border-white bg-white text-[#0F172A]' : 'border-white/20 bg-black/40 text-white hover:border-white/40'
      }`}
    >
      {icon}
      <span className="leading-tight">
        <span className={`block text-[10px] font-medium ${active ? 'text-zinc-500' : 'text-zinc-400'}`}>{top}</span>
        <span className="block text-base font-bold tracking-tight">{bottom}</span>
      </span>
    </button>
  );
}

/** Static, illustrative preview of the driver app's job list. */
function PhonePreview({ isFr }: { isFr: boolean }) {
  const jobs = [
    { time: '07:00', client: 'Construction Laval', place: 'Boul. Saint-Martin, Laval', status: isFr ? 'Au travail' : 'Working', tone: 'bg-blue-100 text-blue-700' },
    { time: '11:30', client: 'Béton Rive-Nord', place: 'Rue Principale, Terrebonne', status: isFr ? 'Prévu' : 'Scheduled', tone: 'bg-zinc-100 text-zinc-600' },
    { time: '14:00', client: 'Excavation Gagnon', place: 'Ch. de la Côte, Mirabel', status: isFr ? 'Prévu' : 'Scheduled', tone: 'bg-zinc-100 text-zinc-600' },
  ];
  return (
    <motion.div
      initial={{ opacity: 0, y: 24 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
      className="relative mx-auto w-full max-w-[300px]"
      aria-hidden="true"
    >
      {/* Floating notification */}
      <motion.div
        initial={{ opacity: 0, x: 20, y: -6 }}
        whileInView={{ opacity: 1, x: 0, y: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5, delay: 0.6, ease: [0.22, 1, 0.36, 1] }}
        className="absolute -right-4 sm:-right-14 top-16 z-10 w-52 rounded-2xl border border-white/10 bg-white/90 backdrop-blur p-3 text-zinc-900 shadow-2xl"
      >
        <div className="flex items-start gap-2.5">
          <div className="h-7 w-7 shrink-0 rounded-lg bg-[#0F172A] text-white flex items-center justify-center">
            <Bell className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0">
            <div className="text-[10px] font-bold">{isFr ? 'Nouveau travail assigné' : 'New job assigned'}</div>
            <div className="text-[9px] text-zinc-500 truncate">Excavation Gagnon · 14:00</div>
          </div>
        </div>
      </motion.div>

      {/* Floating receipt chip */}
      <motion.div
        initial={{ opacity: 0, x: -20 }}
        whileInView={{ opacity: 1, x: 0 }}
        viewport={{ once: true }}
        transition={{ duration: 0.5, delay: 0.8, ease: [0.22, 1, 0.36, 1] }}
        className="absolute -left-4 sm:-left-14 bottom-24 z-10 rounded-2xl border border-white/10 bg-[#0F172A]/95 backdrop-blur px-3 py-2.5 shadow-2xl"
      >
        <div className="flex items-center gap-2">
          <div className="h-6 w-6 rounded-full bg-emerald-500/20 flex items-center justify-center">
            <Check className="h-3.5 w-3.5 text-emerald-400" />
          </div>
          <div>
            <div className="text-[10px] font-bold text-white">{isFr ? 'Reçu envoyé' : 'Receipt sent'}</div>
            <div className="text-[9px] text-zinc-400">{isFr ? 'Carburant · 182,40 $' : 'Fuel · $182.40'}</div>
          </div>
        </div>
      </motion.div>

      <div className="rounded-[2.6rem] border border-white/15 bg-gradient-to-b from-[#334155] to-[#1E293B] p-2.5 shadow-[0_40px_100px_rgba(0,0,0,0.55)]">
        <div className="rounded-[2.1rem] overflow-hidden bg-zinc-50 text-zinc-900">
          <div className="bg-[#0F172A] text-white px-4 pt-5 pb-4">
            <div className="mx-auto mb-3 h-5 w-20 rounded-full bg-black" />
            <div className="text-[10px] text-zinc-400">{isFr ? 'Bonjour' : 'Good morning'}</div>
            <div className="text-sm font-bold">Jean-Luc</div>
            <div className="mt-3 grid grid-cols-3 gap-1.5 text-center">
              {[
                [isFr ? 'Actifs' : 'Active', '3'],
                [isFr ? 'Semaine' : 'Week', '32h'],
                [isFr ? 'Reçus' : 'Bills', '5'],
              ].map(([label, value]) => (
                <div key={label} className="rounded-lg bg-white/10 py-1.5">
                  <div className="text-[8px] uppercase tracking-wider text-zinc-400">{label}</div>
                  <div className="text-xs font-bold">{value}</div>
                </div>
              ))}
            </div>
          </div>
          <div className="p-3 space-y-2">
            {jobs.map((j) => (
              <div key={j.client} className="rounded-xl bg-white border border-zinc-200 p-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-mono font-bold text-zinc-500">{j.time}</span>
                  <span className={`text-[8px] font-bold px-1.5 py-0.5 rounded-full ${j.tone}`}>{j.status}</span>
                </div>
                <div className="text-[11px] font-bold mt-1">{j.client}</div>
                <div className="text-[9px] text-zinc-500">{j.place}</div>
              </div>
            ))}
            <div className="pt-1 grid grid-cols-4 gap-1 rounded-full bg-[#0F172A] p-1">
              {[isFr ? 'Travaux' : 'Jobs', isFr ? 'Reçus' : 'Bills', isFr ? 'Semaine' : 'Week', isFr ? 'Profil' : 'Profile'].map((t, i) => (
                <div key={t} className={`text-center text-[8px] font-semibold py-1 rounded-full ${i === 0 ? 'bg-white text-zinc-900' : 'text-zinc-300'}`}>
                  {t}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
}
