import { useState } from 'react';
import { Link } from 'react-router';
import { motion } from 'framer-motion';
import {
  Bell,
  Camera,
  Check,
  Clock,
  Download,
  Globe,
  Navigation,
  Smartphone,
  Truck,
  type LucideIcon,
} from 'lucide-react';
import { promptInstall, useInstallPrompt } from '../../utils/installPrompt.ts';

type Platform = 'ios' | 'android' | 'desktop';

function detectPlatform(): Platform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent;
  if (/iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

const FEATURES: Array<{ icon: LucideIcon; en: string; fr: string; descEn: string; descFr: string }> = [
  {
    icon: Navigation,
    en: 'Jobs and directions',
    fr: 'Travaux et itinéraires',
    descEn: 'Today’s jobs with client, site and times — open turn-by-turn directions in one tap.',
    descFr: 'Les travaux du jour avec client, chantier et heures — itinéraire en un seul geste.',
  },
  {
    icon: Clock,
    en: 'Job status and breaks',
    fr: 'Statut et pauses',
    descEn: 'On the way → Working → Done. Hours and breaks are timed automatically.',
    descFr: 'En route → Au travail → Terminé. Les heures et pauses sont chronométrées automatiquement.',
  },
  {
    icon: Camera,
    en: 'Photo receipts',
    fr: 'Reçus en photo',
    descEn: 'Snap fuel, toll and job bills — filed under the right job, no paper to hand in.',
    descFr: 'Photographiez carburant, péages et factures — classés au bon travail, sans papier.',
  },
  {
    icon: Bell,
    en: 'Instant notifications',
    fr: 'Notifications instantanées',
    descEn: 'New jobs and schedule changes arrive on the phone right away.',
    descFr: 'Nouveaux travaux et changements d’horaire reçus aussitôt sur le téléphone.',
  },
  {
    icon: Truck,
    en: 'Weekly timesheet',
    fr: 'Feuille de temps',
    descEn: 'Built from the week’s jobs automatically — review and submit in seconds.',
    descFr: 'Créée automatiquement à partir des travaux — vérifiez et soumettez en quelques secondes.',
  },
  {
    icon: Globe,
    en: 'English and French',
    fr: 'Français et anglais',
    descEn: 'Each driver chooses their language; it follows them on any phone.',
    descFr: 'Chaque chauffeur choisit sa langue, sur n’importe quel téléphone.',
  },
];

export function DriverAppSection({ isFr }: { isFr: boolean }) {
  const platform = detectPlatform();
  const { canInstall, installed } = useInstallPrompt();
  const [showSteps, setShowSteps] = useState(false);
  const [installing, setInstalling] = useState(false);
  const loginHost = typeof window !== 'undefined' ? `${window.location.host}/login` : '/login';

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
    setShowSteps((v) => !v);
  }

  const steps =
    platform === 'ios'
      ? isFr
        ? ['Ouvrez ce site dans Safari.', 'Touchez Partager ⬆️ → « Sur l’écran d’accueil ».', 'Touchez « Ajouter ». L’app apparaît sur votre écran d’accueil.']
        : ['Open this site in Safari.', 'Tap Share ⬆️ → “Add to Home Screen”.', 'Tap “Add”. The app appears on your Home Screen.']
      : platform === 'android'
        ? isFr
          ? ['Touchez le menu ⋮ du navigateur.', 'Touchez « Installer l’application » ou « Ajouter à l’écran d’accueil ».', 'Confirmez. L’app apparaît sur votre écran d’accueil.']
          : ['Tap the browser menu ⋮.', 'Tap “Install app” or “Add to Home screen”.', 'Confirm. The app appears on your home screen.']
        : isFr
          ? [`Sur le téléphone du chauffeur, ouvrez ${loginHost}.`, 'Android : touchez « Installer l’app ». iPhone : Partager ⬆️ → « Sur l’écran d’accueil ».', 'Connectez-vous avec les identifiants reçus par courriel.']
          : [`On the driver’s phone, open ${loginHost}.`, 'Android: tap “Install the app”. iPhone: Share ⬆️ → “Add to Home Screen”.', 'Sign in with the login details from the welcome email.'];

  const installLabel = installed
    ? isFr ? 'App déjà installée' : 'App installed'
    : platform === 'ios'
      ? isFr ? 'Installer sur iPhone' : 'Install on iPhone'
      : platform === 'android'
        ? isFr ? 'Installer sur Android' : 'Install on Android'
        : canInstall
          ? isFr ? 'Installer l’app' : 'Install the app'
          : isFr ? 'Comment installer sur un téléphone' : 'How to install on a phone';

  return (
    <section id="driver-app" className="scroll-mt-24 bg-[#0F172A] text-white py-20 px-6 border-b border-white/10">
      <div className="max-w-6xl mx-auto grid lg:grid-cols-[1.15fr_0.85fr] gap-12 lg:gap-16 items-center">
        <div className="space-y-8">
          <div className="space-y-3">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
              {isFr ? 'Application chauffeur' : 'Driver app'}
            </div>
            <h2 className="text-2xl sm:text-4xl font-extrabold tracking-tight leading-tight">
              {isFr ? 'Tout le travail du chauffeur, dans sa poche.' : 'Everything your drivers need, in their pocket.'}
            </h2>
            <p className="text-sm sm:text-base text-zinc-400 leading-relaxed max-w-xl">
              {isFr
                ? 'Fonctionne sur tout iPhone ou Android. S’installe depuis le navigateur en quelques secondes — sans magasin d’applications et sans mise à jour à gérer.'
                : 'Works on any iPhone or Android phone. Installs from the browser in seconds — no app store, and no updates to manage.'}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 gap-x-8 gap-y-5">
            {FEATURES.map((f) => (
              <div key={f.en} className="flex gap-3">
                <f.icon className="h-4 w-4 mt-0.5 shrink-0 text-[#60A5FA]" />
                <div className="space-y-0.5">
                  <div className="text-sm font-semibold">{isFr ? f.fr : f.en}</div>
                  <p className="text-xs text-zinc-400 leading-relaxed">{isFr ? f.descFr : f.descEn}</p>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-4 pt-2">
            <div className="flex flex-col sm:flex-row gap-3">
              <button
                type="button"
                disabled={installed || installing}
                onClick={() => void handleInstall()}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white text-[#0F172A] text-sm font-bold hover:bg-zinc-100 disabled:opacity-60 disabled:cursor-default cursor-pointer transition"
              >
                <Download className="h-4 w-4" />
                {installing ? (isFr ? 'Installation…' : 'Installing…') : installLabel}
              </button>
              <Link
                to="/login"
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-white/20 hover:bg-white/10 text-sm font-semibold transition"
              >
                <Smartphone className="h-4 w-4" />
                {isFr ? 'Ouvrir l’app chauffeur' : 'Open the driver app'}
              </Link>
            </div>

            {showSteps && (
              <ol className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-2 text-sm text-zinc-300 max-w-xl">
                {steps.map((s, i) => (
                  <li key={s} className="flex gap-2.5">
                    <span className="h-5 w-5 shrink-0 rounded-full bg-white/10 text-white text-[11px] font-bold flex items-center justify-center">
                      {i + 1}
                    </span>
                    <span>{s}</span>
                  </li>
                ))}
              </ol>
            )}

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-zinc-400">
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-zinc-300" /> iPhone &amp; iPad</span>
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-zinc-300" /> Android</span>
              <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-zinc-300" /> {isFr ? 'Aucun magasin d’applications' : 'No app store needed'}</span>
            </div>
            <p className="text-xs text-zinc-500">
              {isFr
                ? 'Les comptes chauffeurs sont créés par l’administrateur de votre entreprise. Chaque chauffeur reçoit ses identifiants par courriel.'
                : 'Driver accounts are created by your company administrator. Each driver receives their login details by email.'}
            </p>
          </div>
        </div>

        <PhonePreview isFr={isFr} />
      </div>
    </section>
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
      className="mx-auto w-full max-w-[300px]"
      aria-hidden="true"
    >
      <div className="rounded-[2.4rem] border border-white/15 bg-[#1E293B] p-2.5 shadow-[0_30px_80px_rgba(0,0,0,0.45)]">
        <div className="rounded-[1.9rem] overflow-hidden bg-zinc-50 text-zinc-900">
          <div className="bg-[#0F172A] text-white px-4 pt-5 pb-4">
            <div className="mx-auto mb-3 h-1.5 w-16 rounded-full bg-white/20" />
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
