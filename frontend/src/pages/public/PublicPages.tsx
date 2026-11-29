import { useEffect, useState, type FormEvent } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Truck,
  CalendarRange,
  MapPin,
  MessageSquareText,
  Smartphone,
  FileCheck2,
  Fuel,
  Clock,
  Wrench,
  BarChart3,
  Globe,
  ArrowRight,
  CheckCircle2,
  ShieldCheck,
  Search,
  PlayCircle,
  Check,
  Cloud,
  Download,
  Calendar,
  LayoutDashboard,
  Menu,
  X,
} from 'lucide-react';
import { apiFetch, ApiClientError } from '../../services/api/client.ts';
import { useAuthStore, type AuthUser } from '../../stores/authStore.ts';
import { InteractiveProductSimulation } from './InteractiveProductSimulation.tsx';

function PublicHeader({ floating = false }: { floating?: boolean }) {
  const { locale, setLocale } = useAuthStore();
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const isFr = locale === 'fr-CA';

  const links = [
    { to: '/', label: isFr ? 'Accueil' : 'Home', active: pathname === '/' },
    { to: '/why-veloce', label: isFr ? 'Avantages' : 'Why DP FleetCore', active: pathname === '/why-veloce' },
    { to: '/modules', label: isFr ? 'Modules' : 'Modules', active: pathname === '/modules' },
    { to: '/how-it-works', label: isFr ? 'Déploiement' : 'How It Works', active: pathname === '/how-it-works' },
    { to: '/application-status', label: isFr ? 'Suivi' : 'Status', active: pathname === '/application-status' },
  ];

  return (
    <motion.header
      initial={{ y: -20, opacity: 0 }}
      animate={{ y: 0, opacity: 1 }}
      transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
      className={`fixed top-0 inset-x-0 z-50 px-4 sm:px-6 ${floating ? 'pt-4 pb-2 pointer-events-none' : 'py-3 bg-[#0F172A]/95 backdrop-blur-md border-b border-white/10'}`}
    >
      <div className="pointer-events-auto max-w-6xl mx-auto rounded-full bg-[#1E293B]/92 backdrop-blur-md border border-white/15 shadow-[0_10px_30px_rgba(0,0,0,0.35)] px-3.5 sm:px-5 h-13 sm:h-14 flex items-center justify-between gap-2 sm:gap-3">
        {/* Left: DP FleetCore Brand Wordmark */}
        <Link to="/" className="group flex items-center gap-2 sm:gap-2.5 shrink-0 min-w-0">
          <motion.div
            whileHover={{ rotate: -6, scale: 1.06 }}
            whileTap={{ scale: 0.95 }}
            transition={{ type: 'spring', stiffness: 450, damping: 24 }}
            className="h-7 w-7 rounded-lg bg-zinc-700 border border-white/15 text-white flex items-center justify-center shadow-sm shrink-0"
          >
            <Truck className="h-4 w-4 text-zinc-100" />
          </motion.div>
          <span className="text-xs sm:text-sm font-extrabold tracking-[0.06em] text-white whitespace-nowrap">
            DP <span className="text-zinc-300 font-bold">FLEETCORE</span>
          </span>
        </Link>

        {/* Center: Inner Pill Nav with Sliding Spring Active Indicator */}
        <nav className="hidden lg:flex items-center gap-1 rounded-full bg-white/[0.05] border border-white/10 p-1">
          {links.map((l) => (
            <Link
              key={l.to}
              to={l.to}
              className={`relative px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors ${
                l.active ? 'text-zinc-900 font-semibold' : 'text-zinc-300 hover:text-white'
              }`}
            >
              {l.active && (
                <motion.span
                  layoutId="public-nav-active-pill"
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-full bg-white shadow-sm"
                />
              )}
              <span className="relative z-10">{l.label}</span>
            </Link>
          ))}
        </nav>

        {/* Right: Language + Login + Gold Pill CTA + Mobile Hamburger */}
        <div className="flex items-center gap-1.5 sm:gap-3 shrink-0">
          <motion.button
            type="button"
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium text-zinc-300 hover:text-white hover:bg-white/10 cursor-pointer transition-colors whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" /> {isFr ? 'EN' : 'FR'}
          </motion.button>
          <Link to="/login" className="hidden sm:inline-block text-xs font-semibold text-zinc-200 hover:text-white px-2 py-1 whitespace-nowrap transition-colors">
            {isFr ? 'Connexion' : 'Log in'}
          </Link>
          <motion.div whileHover={{ scale: 1.03 }} whileTap={{ scale: 0.97 }} transition={{ type: 'spring', stiffness: 450, damping: 25 }} className="shrink-0">
            <Link
              to="/request-access"
              className={`group px-3 sm:px-4 py-1.5 sm:py-2 rounded-full text-[11px] sm:text-xs font-bold flex items-center gap-1 sm:gap-1.5 shadow-md whitespace-nowrap transition-colors ${
                pathname === '/request-access'
                  ? 'bg-[#F59E0B] text-[#0F172A] ring-2 ring-[#F59E0B]/50'
                  : 'bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A]'
              }`}
            >
              <span>{isFr ? 'Accès' : 'Get started'}</span>
              <ArrowRight className="h-3 w-3 sm:h-3.5 sm:w-3.5 shrink-0 transition-transform group-hover:translate-x-0.5" />
            </Link>
          </motion.div>
          <motion.button
            type="button"
            whileTap={{ scale: 0.9 }}
            onClick={() => setMenuOpen((v) => !v)}
            className="lg:hidden h-8 w-8 rounded-full bg-white/[0.08] hover:bg-white/15 border border-white/10 text-zinc-100 flex items-center justify-center shrink-0 cursor-pointer"
            aria-label="Toggle menu"
          >
            {menuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
          </motion.button>
        </div>
      </div>

      <AnimatePresence>
        {menuOpen && (
          <motion.div
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            className="pointer-events-auto lg:hidden max-w-6xl mx-auto mt-2 rounded-2xl bg-[#1E293B]/95 backdrop-blur-xl border border-white/15 p-3.5 flex flex-col gap-1.5 text-xs shadow-2xl"
          >
            {links.map((l) => (
              <Link
                key={l.to}
                to={l.to}
                onClick={() => setMenuOpen(false)}
                className={`px-3.5 py-2.5 rounded-xl transition-colors ${l.active ? 'bg-white text-zinc-900 font-semibold' : 'text-zinc-200 hover:bg-white/10'}`}
              >
                {l.label}
              </Link>
            ))}
            <div className="my-1 border-t border-white/10" />
            <div className="grid grid-cols-2 gap-2 pt-0.5">
              <Link
                to="/login"
                onClick={() => setMenuOpen(false)}
                className="px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-center transition-colors"
              >
                {isFr ? 'Connexion' : 'Log in'}
              </Link>
              <button
                type="button"
                onClick={() => { setLocale(isFr ? 'en-CA' : 'fr-CA'); setMenuOpen(false); }}
                className="px-3.5 py-2.5 rounded-xl bg-white/[0.06] hover:bg-white/10 border border-white/10 text-zinc-200 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5" /> {isFr ? 'English' : 'Français'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.header>
  );
}

export function PublicLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, [pathname]);

  return (
    <div className="min-h-screen bg-[#0F172A]">
      <PublicHeader floating />
      <AnimatePresence mode="wait">
        <motion.div
          key={pathname}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <Outlet />
        </motion.div>
      </AnimatePresence>
    </div>
  );
}

function PublicFooter() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  return (
    <footer className="mt-auto border-t border-white/10 bg-[#0F172A] py-8 px-6 text-xs text-zinc-400">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-extrabold tracking-wider text-white">DP <span className="text-zinc-300">FLEETCORE</span></span> · © {new Date().getFullYear()} Dulan Progiciel (Pvt) Ltd · {isFr ? 'Système unifié de flotte et d’administration' : 'Unified Fleet & Office Operating System'}
        </div>
        <div className="flex flex-wrap gap-4">
          <Link to="/why-veloce" className="hover:text-white">{isFr ? 'Avantages' : 'Why DP FleetCore'}</Link>
          <Link to="/modules" className="hover:text-white">{isFr ? 'Modules' : 'Modules'}</Link>
          <Link to="/how-it-works" className="hover:text-white">{isFr ? 'Déploiement' : 'How It Works'}</Link>
          <Link to="/request-access" className="hover:text-white">{isFr ? 'Demander l’accès' : 'Request Access'}</Link>
          <Link to="/application-status" className="hover:text-white">{isFr ? 'Statut' : 'Status'}</Link>
          <Link to="/login" className="hover:text-white">{isFr ? 'Connexion' : 'Login'}</Link>
        </div>
      </div>
    </footer>
  );
}

function PublicCtaCard() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, amount: 0.2 }}
      transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
      className="rounded-3xl bg-[#0F172A] text-white p-8 sm:p-10 flex flex-col sm:flex-row items-center justify-between gap-6 border border-zinc-800"
    >
      <div className="space-y-1.5 text-center sm:text-left">
        <h3 className="text-xl sm:text-2xl font-bold">
          {isFr ? 'Prêt à unifier votre répartition et votre administration ?' : 'Ready to unify your dispatch and back-office?'}
        </h3>
        <p className="text-xs sm:text-sm text-zinc-400">
          {isFr ? 'Demandez l’accès à DP FleetCore (par Dulan Progiciel) pour obtenir votre espace entreprise isolé.' : 'Request access to DP FleetCore (by Dulan Progiciel) for your own approved, isolated workspace.'}
        </p>
      </div>
      <div className="flex flex-wrap gap-3 shrink-0">
        <Link to="/request-access" className="px-5 py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-xs font-bold flex items-center gap-1.5 transition">
          {isFr ? 'Demander l’accès' : 'Get started'} <ArrowRight className="h-4 w-4" />
        </Link>
        <Link to="/application-status" className="px-5 py-3 rounded-xl border border-white/20 hover:bg-white/10 text-white text-xs font-semibold transition">
          {isFr ? 'Suivre une demande' : 'Track Application'}
        </Link>
      </div>
    </motion.div>
  );
}

// ── 1. Public SaaS Landing Page (/) — Black & White Enterprise Theme ───────
export function LandingPage() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';

  const features = [
    { icon: CalendarRange, fr: 'Répartition en 11 états', en: '11-State Dispatch Board', descFr: 'Cycle complet de demandé à fermé, recherche rapide chauffeur/véhicule, blocage des conflits et contrôle de concurrence.', descEn: 'Full requested-to-closed lifecycle, searchable driver & vehicle selectors, overlap conflict blocks, and optimistic concurrency.' },
    { icon: MessageSquareText, fr: 'Portail client & conversion 1 clic', en: 'Client Portal & 1-Click Job Conversion', descFr: 'Les clients soumettent leurs demandes dans un portail isolé; le répartiteur répond et convertit en travail VF-YYYYMMDD-XXXXXX.', descEn: 'Customers submit service requests in an isolated portal; dispatchers reply and convert to a VF-YYYYMMDD-XXXXXX job in one click.' },
    { icon: Smartphone, fr: 'Portail mobile chauffeur (PWA)', en: 'Mobile-First Driver PWA', descFr: 'Interface cabine 390×844, progression ordonnée en 5 étapes, navigation Google Maps et soumission de reçus photo/PDF.', descEn: 'Cab-ready 390×844 interface with strict 5-step job progression, Google Maps navigation, and camera/PDF receipt uploads.' },
    { icon: FileCheck2, fr: 'Factures Travaux, Essence & Autres', en: 'Job, Gas & Other Bills (Pont/Péage)', descFr: 'Files séparées pour travaux (heure/tonne/voyage), cartes carburant (litres/CAD) et péages avec approbation immuable.', descEn: 'Dedicated review queues for Job Bills (By Hour/Ton/A Voyage), Gas Bills (fuel cards & litres), and Other Bills (Pont/Péage).' },
    { icon: Clock, fr: 'Feuilles de temps hebdomadaires', en: 'Exact Weekly Timesheets', descFr: 'Formule transparente (Fin − Début) − Pause sans déduction cachée, cycle de paie complet et cumul automatique des factures approuvées.', descEn: 'Transparent (End − Start) − Break math with zero hidden deductions, 8-state payroll review, and approved-bill rollups.' },
    { icon: Fuel, fr: 'Opérations Neige Québec', en: 'Quebec Snow Operations', descFr: 'Suivi dédié des routes hivernales, épandage et déneigement liés aux travaux actifs et à votre flotte.', descEn: 'Dedicated winter snow-clearing and salting tracker linked directly to active dispatch jobs and trucks.' },
    { icon: Wrench, fr: 'Entretien & fenêtres de blocage', en: 'Maintenance & Dispatch Locks', descFr: 'Planifiez les réparations avec fenêtre d’indisponibilité : le véhicule est automatiquement bloqué à la répartition jusqu’à complétion.', descEn: 'Schedule preventive or corrective maintenance windows that automatically block vehicle dispatch until marked complete.' },
    { icon: MapPin, fr: 'Carte en direct & coffre documents', en: 'Live Operations Map & Private Vault', descFr: 'Carte MapLibre des chantiers actifs et camions en cour, plus stockage privé sans aucune URL publique (12 Mo max).', descEn: 'MapLibre live map plotting job destinations and idle yard trucks, plus private authenticated document storage (12 MB max).' },
    { icon: BarChart3, fr: 'Rapports, CSV & 6 rôles RBAC', en: 'KPI Reports, CSV Exports & 6-Role RBAC', descFr: 'Indicateurs filtrés par dates, exports CSV sécurisés, vue impression, rôle lecture seule et surcharges auditées Super Admin.', descEn: 'Date-filtered KPI tiles, formula-safe Jobs & Bills CSV exports, print view, read-only Report Viewer, and Super Admin overrides.' },
  ];

  const roleCards = [
    {
      roleFr: 'Répartiteurs',
      roleEn: 'Dispatchers',
      titleFr: 'Assignez plus vite, sans double réservation',
      titleEn: 'Dispatch faster with zero double-bookings',
      pointsFr: ['Convertissez les demandes clients en travaux VF en 1 clic', 'Blocage automatique des chevauchements et véhicules en entretien', 'Sélecteurs avec recherche instantanée pour chauffeurs, camions et clients'],
      pointsEn: ['Convert Client Portal requests into VF jobs in 1 click', 'Automatic blocks on overlapping shifts and maintenance windows', 'Instant search dropdowns for drivers, vehicles, and clients'],
    },
    {
      roleFr: 'Administration & Paie',
      roleEn: 'Admin & Back-Office',
      titleFr: 'Factures vérifiées et paie hebdomadaire exacte',
      titleEn: 'Verified bills and dispute-free weekly payroll',
      pointsFr: ['Approuvez ou rejetez (avec motif) les factures Travaux, Essence et Pont/Péage', 'Feuilles hebdomadaires (Fin − Début) − Pause verrouillées après révision', 'Exports CSV Jobs & Factures prêts pour votre comptabilité'],
      pointsEn: ['Approve or reject (with required reason) Job, Gas, and Pont/Péage bills', 'Exact (End − Start) − Break weekly timesheets locked on review', 'Accounting-ready Jobs CSV & Bills CSV downloads plus print views'],
    },
    {
      roleFr: 'Chauffeurs (Mobile)',
      roleEn: 'Drivers (Mobile PWA)',
      titleFr: 'Une interface mobile conçue pour la cabine',
      titleEn: 'A mobile experience built for the cab',
      pointsFr: ['Bouton 56px guidé en 5 étapes : Accepter → En route → Arrivé → En cours → Terminé', 'Navigation Google Maps en 1 touche et puces Trajet / Travail', 'Capture photo/PDF des reçus et soumission de la semaine en un clic'],
      pointsEn: ['56px guided 5-step flow: Accept → En route → Arrived → Working → Completed', 'One-tap Google Maps navigation plus live Travel / Work hour chips', 'Camera/PDF receipt uploads and tap-to-edit weekly timesheet submission'],
    },
    {
      roleFr: 'Clients, Direction & Audit',
      roleEn: 'Clients & Executives',
      titleFr: 'Transparence client et gouvernance complète',
      titleEn: 'Client self-service and full governance',
      pointsFr: ['Portail Client isolé pour soumettre et suivre les demandes en direct', 'Rôle Report Viewer lecture seule (Rapports + Carte en direct uniquement)', 'Isolation stricte MySQL, hiérarchie 6 rôles et journal d’audit immuable'],
      pointsEn: ['Isolated Client Portal to submit service requests and track live updates', 'Read-only Report Viewer role (Reports + Live Map only)', 'Strict MySQL tenant isolation, 6-role RBAC hierarchy, and immutable audit trail'],
    },
  ];

  const beforeItems = isFr
    ? [
        'Demandes clients éparpillées par téléphone, textos et courriels',
        'Reçus de carburant, péages et billets perdus avant la fin de semaine',
        'Disputes sur les heures travaillées et déductions manuelles imprécises',
        'Camions assignés par erreur pendant une réparation ou un double quart',
        'Outils séparés pour la répartition, les chauffeurs et la comptabilité',
      ]
    : [
        'Client service requests scattered across calls, texts, and emails',
        'Lost fuel receipts, toll slips, and job tickets delaying weekly billing',
        'Weekly timesheet disputes and manual spreadsheet recalculations',
        'Trucks accidentally double-booked or dispatched during maintenance',
        'Paying for separate dispatching tools and back-office admin software',
      ];

  const afterItems = isFr
    ? [
        'Portail Client dédié avec conversion en travail VF en un clic',
        'Reçus photo/PDF privés (Job, Essence, Pont/Péage) et approbation immuable',
        'Feuilles de temps exactes (Fin − Début) − Pause et cycle de paie complet',
        'Blocage automatique des conflits d’horaire et fenêtres d’entretien',
        'Une seule plateforme unifiée : Répartition, Chauffeurs, Carte, Neige et Rapports',
      ]
    : [
        'Dedicated Client Portal with 1-click conversion into tracked VF jobs',
        'Private Job, Gas & Pont/Péage receipt uploads with immutable approvals',
        'Exact (End − Start) − Break weekly timesheets with 8-state payroll flow',
        'Automatic schedule-overlap protection and maintenance-window locks',
        'One unified OS: Dispatch, Driver PWA, Live Map, Snow Ops, and CSV Reports',
      ];

  const steps = isFr
    ? [
        'Soumettez votre demande d’accès entreprise en ligne',
        'Vérifiez votre courriel et obtenez l’approbation Super Admin',
        'Activez votre espace isolé avec mot de passe sécurisé',
        'Ajoutez flotte, chauffeurs (avec accès mobile) et clients',
        'Opérez répartition, portail client, factures, paie et rapports en direct',
      ]
    : [
        'Submit your company access request online',
        'Verify your email and receive Platform Super Admin approval',
        'Activate your isolated company workspace with a secure password',
        'Add your fleet, drivers (with instant mobile logins), and clients',
        'Run dispatch, Client Portal, Driver PWA, bills, timesheets, and reports live',
      ];

  return (
    <div className="min-h-screen flex flex-col bg-[#0F172A] text-white">
      {/* Dark Gray & White Hero */}
      <div
        className="relative overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(55% 45% at 50% 10%, rgba(255, 255, 255, 0.11), transparent 70%), radial-gradient(45% 40% at 85% 30%, rgba(255, 255, 255, 0.06), transparent 70%), linear-gradient(to right, rgba(255,255,255,0.035) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.035) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 48px 48px, 48px 48px',
        }}
      >

        {/* Subtle silver-white light ribbons */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 420"
          fill="none"
          className="pointer-events-none absolute inset-x-0 top-24 w-full h-[380px] opacity-35"
        >
          <defs>
            <linearGradient id="vf-mono-1" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0" />
              <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.65" />
              <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
            </linearGradient>
            <linearGradient id="vf-mono-2" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#A1A1AA" stopOpacity="0" />
              <stop offset="50%" stopColor="#E4E4E7" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#A1A1AA" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d="M-80 280 C 320 180, 680 340, 1520 150" stroke="url(#vf-mono-1)" strokeWidth="2" />
          <path d="M-60 315 C 380 230, 760 285, 1500 205" stroke="url(#vf-mono-2)" strokeWidth="1.5" />
          <path d="M-40 245 C 420 310, 880 140, 1520 260" stroke="url(#vf-mono-2)" strokeWidth="1" opacity="0.6" />
        </svg>

        <section className="relative z-10 max-w-5xl mx-auto px-6 pt-28 sm:pt-32 pb-12 text-center space-y-6">
          <motion.h1
            initial={{ opacity: 0, y: 22 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="text-4xl sm:text-6xl font-extrabold tracking-tight leading-[1.06]"
          >
            <span className="block text-white">
              {isFr ? 'Un cœur. Contrôle total.' : 'One Core. Total Control.'}
            </span>
            <span className="block bg-gradient-to-r from-[#60A5FA] via-white to-[#F59E0B] bg-clip-text text-transparent">
              {isFr ? 'Répartition & Administration Unifiées.' : 'Fleet Dispatching & Back-Office Unified.'}
            </span>
          </motion.h1>

          <motion.p
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.1, ease: [0.22, 1, 0.36, 1] }}
            className="text-slate-300 text-base sm:text-lg max-w-2xl mx-auto leading-relaxed"
          >
            {isFr
              ? 'Cessez de payer pour des outils de répartition et d’administration séparés. DP FleetCore par Dulan Progiciel connecte chauffeurs, répartiteurs et bureau sur une seule plateforme.'
              : 'Stop paying for separate dispatching tools and office accounting/admin software. DP FleetCore connects your drivers, dispatchers, and back-office team on one single platform.'}
          </motion.p>

          {/* High-Contrast Hero CTAs */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3 pt-2 max-w-md sm:max-w-none mx-auto"
          >
            <Link
              to="/login"
              className="w-full sm:w-auto justify-center px-6 py-3 rounded-xl bg-white hover:bg-slate-100 text-[#0F172A] font-bold text-sm flex items-center gap-2 shadow-lg transition hover:-translate-y-0.5"
            >
              <span>{isFr ? 'Connexion' : 'Sign In'}</span>
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/request-access"
              className="w-full sm:w-auto justify-center group px-6 py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] font-bold text-sm flex items-center gap-2 shadow-lg transition hover:-translate-y-0.5"
            >
              <span>{isFr ? 'Demander l’accès entreprise' : 'Request Company Access'}</span>
              <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
            </Link>
            <a
              href="#simulation"
              className="w-full sm:w-auto justify-center px-6 py-3 rounded-xl bg-[#F59E0B]/15 hover:bg-[#F59E0B]/25 border border-[#F59E0B]/40 backdrop-blur text-[#FDE68A] font-semibold text-sm flex items-center gap-2 transition hover:-translate-y-0.5"
            >
              <PlayCircle className="h-4 w-4 text-[#F59E0B]" />
              <span>{isFr ? 'Voir la simulation' : 'Watch Simulation'}</span>
            </a>
          </motion.div>

          {/* Micro Trust Row */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.5, delay: 0.28 }}
            className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-2 text-xs text-slate-300"
          >
            <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-[#F59E0B]" /> {isFr ? 'Onboarding guidé' : 'Guided onboarding'}</span>
            <span className="inline-flex items-center gap-1.5"><ShieldCheck className="h-3.5 w-3.5 text-[#F59E0B]" /> {isFr ? 'Espace entreprise dédié' : 'Dedicated company workspace'}</span>
            <span className="inline-flex items-center gap-1.5"><Cloud className="h-3.5 w-3.5 text-[#F59E0B]" /> {isFr ? 'Répartition & bureau unifiés' : 'Dispatch & back-office unified'}</span>
          </motion.div>
        </section>

        {/* Peeking Monochrome Workspace Preview Frame */}
        <motion.div
          initial={{ opacity: 0, y: 36 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.65, delay: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="relative z-10 max-w-5xl mx-auto px-4 sm:px-6"
        >
          <div className="rounded-t-2xl border-t border-x border-white/20 bg-white text-zinc-800 shadow-[0_-12px_60px_rgba(0,0,0,0.75)] overflow-hidden">
            <div className="grid grid-cols-12 min-h-[215px]">
              {/* Pure Black Mini Sidebar */}
              <div className="hidden sm:flex sm:col-span-3 md:col-span-2 bg-[#0F172A] text-zinc-300 p-4 flex-col gap-2 border-r border-zinc-800">
                <div className="text-[11px] font-extrabold tracking-[0.08em] text-white mb-2">
                  DP <span className="text-zinc-300">FLEETCORE</span>
                </div>
                <div className="px-2.5 py-1.5 rounded-lg bg-white text-zinc-900 text-[11px] font-semibold flex items-center gap-2">
                  <LayoutDashboard className="h-3.5 w-3.5" />
                  {isFr ? 'Aperçu' : 'Overview'}
                </div>
                {[
                  { icon: CalendarRange, label: isFr ? 'Répartition' : 'Dispatch' },
                  { icon: Truck, label: isFr ? 'Camions' : 'Trucks' },
                  { icon: FileCheck2, label: isFr ? 'Billets' : 'Tickets' },
                  { icon: Wrench, label: 'Garage' },
                ].map((m) => (
                  <div key={m.label} className="px-2.5 py-1 text-[11px] text-zinc-400 flex items-center gap-2">
                    <m.icon className="h-3.5 w-3.5" />
                    {m.label}
                  </div>
                ))}
              </div>

              {/* Pure White Dashboard Preview */}
              <div className="col-span-12 sm:col-span-9 md:col-span-10 p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-bold text-zinc-800">
                      {isFr ? 'Centre de contrôle de votre flotte' : 'Your Fleet Operations Command Centre'}
                    </div>
                    <div className="text-[11px] text-zinc-500">
                      {isFr ? 'Chaque entreprise dispose de son propre espace isolé dans MySQL.' : 'Every approved carrier operates in its own isolated workspace.'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-lg border border-zinc-200 text-zinc-700 inline-flex items-center gap-1">
                      <Calendar className="h-3 w-3" /> {isFr ? 'Cette semaine' : 'This week'}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-[#0F172A] text-white font-medium inline-flex items-center gap-1">
                      <Download className="h-3 w-3" /> Export
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                  {[
                    { icon: Truck, dark: true, title: isFr ? 'Flotte isolée' : 'Tenant Fleet', val: isFr ? 'Temps réel' : 'Live Status', sub: isFr ? 'Dispo · Assigné · Garage' : 'Avail · Assigned · Garage' },
                    { icon: CalendarRange, dark: false, title: isFr ? 'Répartition' : 'Dispatch Board', val: isFr ? 'Multi-camions' : 'Multi-Truck', sub: isFr ? 'Conflits & alertes' : 'Conflict safeguards' },
                    { icon: FileCheck2, dark: true, title: isFr ? 'Billets & OCR' : 'Job Tickets', val: isFr ? 'Vérifiés' : 'Verified Only', sub: isFr ? 'Export XLSX & CSV' : 'XLSX & CSV exports' },
                    { icon: Smartphone, dark: false, title: isFr ? 'App Chauffeur' : 'Driver PWA', val: isFr ? 'Hors ligne' : 'Offline Ready', sub: isFr ? 'Chrono & GPS autorisé' : 'Live timers & GPS' },
                  ].map((c) => (
                    <div key={c.title} className="rounded-xl border border-zinc-200 p-3 flex items-start gap-2.5 bg-zinc-50/70">
                      <div className={`h-8 w-8 rounded-lg flex items-center justify-center shrink-0 ${c.dark ? 'bg-[#0F172A] text-white' : 'bg-white border border-zinc-300 text-zinc-800'}`}>
                        <c.icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] text-zinc-500 truncate">{c.title}</div>
                        <div className="text-xs font-bold text-zinc-800 truncate">{c.val}</div>
                        <div className="text-[10px] text-zinc-600 font-medium truncate">{c.sub}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Interactive Video-Style Product Simulation */}
      <InteractiveProductSimulation />

      {/* Section: Before vs. With DP FleetCore (High-Contrast White Section) */}
      <section id="why-veloce" className="scroll-mt-24 bg-white text-zinc-800 py-20 px-6 border-b border-zinc-200">
        <div className="max-w-6xl mx-auto space-y-12">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500">
              {isFr ? 'Pourquoi choisir DP FleetCore' : 'Why Carriers Switch'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {isFr ? 'Passez du chaos papier à une opération maîtrisée' : 'Move from paper friction to disciplined operations'}
            </h2>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-7 space-y-4">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
                {isFr ? 'Avant · Gestion manuelle' : 'Before · Manual Operations'}
              </div>
              <ul className="space-y-3 text-sm text-zinc-600">
                {beforeItems.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="h-5 w-5 rounded-full border border-zinc-300 text-zinc-400 flex items-center justify-center text-xs shrink-0 mt-0.5">✕</span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-2xl border border-zinc-700 bg-[#0F172A] text-white p-7 space-y-4 shadow-xl">
              <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                {isFr ? 'Avec DP FleetCore' : 'With DP FleetCore'}
              </div>
              <ul className="space-y-3 text-sm text-zinc-200">
                {afterItems.map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <span className="h-5 w-5 rounded-full bg-white text-zinc-900 flex items-center justify-center shrink-0 mt-0.5">
                      <Check className="h-3 w-3" />
                    </span>
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Built for Every Role */}
          <div className="space-y-6 pt-4">
            <h3 className="text-xl font-bold text-center">
              {isFr ? 'Conçu pour chaque rôle de votre entreprise' : 'Designed for Every Team in Your Company'}
            </h3>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {roleCards.map((r) => (
                <div key={r.roleEn} className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3">
                  <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#0F172A] text-white text-[10px] font-semibold uppercase tracking-wider">
                    {isFr ? r.roleFr : r.roleEn}
                  </div>
                  <h4 className="font-bold text-sm leading-snug">{isFr ? r.titleFr : r.titleEn}</h4>
                  <ul className="space-y-1.5 text-xs text-zinc-600">
                    {(isFr ? r.pointsFr : r.pointsEn).map((pt) => (
                      <li key={pt} className="flex items-start gap-1.5">
                        <Check className="h-3.5 w-3.5 text-zinc-800 shrink-0 mt-0.5" />
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 9 Core Operational Modules (Light Gray / Crisp White Cards) */}
      <section id="features" className="scroll-mt-24 bg-zinc-50 text-zinc-800 py-20 px-6 border-b border-zinc-200">
        <div className="max-w-7xl mx-auto space-y-10">
          <div className="text-center max-w-2xl mx-auto space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500">
              {isFr ? 'Suite complète' : 'Complete Operations Suite'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {isFr ? 'Tout ce qu’il faut pour opérer votre flotte' : 'Everything You Need to Run a Modern Carrier'}
            </h2>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {features.map((f, i) => (
              <motion.div
                key={f.en}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.4, delay: (i % 3) * 0.06, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                className="rounded-2xl border border-zinc-200 bg-white p-6 space-y-3 hover:border-zinc-700 hover:shadow-lg transition-shadow"
              >
                <div className="h-10 w-10 rounded-xl bg-[#0F172A] text-white flex items-center justify-center">
                  <f.icon className="h-5 w-5" />
                </div>
                <h3 className="font-bold text-sm">{isFr ? f.fr : f.en}</h3>
                <p className="text-xs text-zinc-600 leading-relaxed">{isFr ? f.descFr : f.descEn}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* 5-Step How It Works + Final CTA */}
      <section id="how-it-works" className="scroll-mt-24 bg-white text-zinc-800 py-20 px-6">
        <div className="max-w-5xl mx-auto space-y-12">
          <div className="text-center space-y-2">
            <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-500">
              {isFr ? 'Déploiement maîtrisé' : 'Controlled Onboarding'}
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
              {isFr ? 'Comment démarrer en 5 étapes' : 'How to Get Started in 5 Steps'}
            </h2>
          </div>

          <div className="grid sm:grid-cols-5 gap-4">
            {steps.map((s, idx) => (
              <div key={idx} className="rounded-2xl border border-zinc-200 bg-zinc-50 p-4 space-y-2.5">
                <div className="h-7 w-7 rounded-full bg-[#0F172A] text-white text-xs font-bold flex items-center justify-center">
                  {idx + 1}
                </div>
                <p className="text-xs font-medium text-zinc-800 leading-snug">{s}</p>
              </div>
            ))}
          </div>

          <PublicCtaCard />
        </div>
      </section>

      <PublicFooter />
    </div>
  );
}

// ── 1B. Why Veloce Page (/why-veloce) ──────────────────────────────────────
export function WhyVelocePage() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';

  const beforeItems = isFr
    ? [
        'Demandes clients éparpillées par téléphone, textos et courriels',
        'Reçus de carburant, péages et billets perdus avant la fin de semaine',
        'Disputes sur les heures travaillées et déductions manuelles imprécises',
        'Camions assignés par erreur pendant une réparation ou un double quart',
        'Outils séparés pour la répartition, les chauffeurs et la comptabilité',
      ]
    : [
        'Client service requests scattered across calls, texts, and emails',
        'Lost fuel receipts, toll slips, and job tickets delaying weekly billing',
        'Weekly timesheet disputes and manual spreadsheet recalculations',
        'Trucks accidentally double-booked or dispatched during maintenance',
        'Paying for separate dispatching tools and back-office admin software',
      ];

  const afterItems = isFr
    ? [
        'Portail Client dédié avec conversion en travail VF en un clic',
        'Reçus photo/PDF privés (Job, Essence, Pont/Péage) et approbation immuable',
        'Feuilles de temps exactes (Fin − Début) − Pause et cycle de paie complet',
        'Blocage automatique des conflits d’horaire et fenêtres d’entretien',
        'Une seule plateforme unifiée : Répartition, Chauffeurs, Carte, Neige et Rapports',
      ]
    : [
        'Dedicated Client Portal with 1-click conversion into tracked VF jobs',
        'Private Job, Gas & Pont/Péage receipt uploads with immutable approvals',
        'Exact (End − Start) − Break weekly timesheets with 8-state payroll flow',
        'Automatic schedule-overlap protection and maintenance-window locks',
        'One unified OS: Dispatch, Driver PWA, Live Map, Snow Ops, and CSV Reports',
      ];

  const roleCards = [
    {
      roleFr: 'Répartiteurs',
      roleEn: 'Dispatchers',
      titleFr: 'Assignez plus vite, sans double réservation',
      titleEn: 'Dispatch faster with zero double-bookings',
      pointsFr: ['Convertissez les demandes clients en travaux VF en 1 clic', 'Blocage automatique des chevauchements et véhicules en entretien', 'Sélecteurs avec recherche instantanée pour chauffeurs, camions et clients'],
      pointsEn: ['Convert Client Portal requests into VF jobs in 1 click', 'Automatic blocks on overlapping shifts and maintenance windows', 'Instant search dropdowns for drivers, vehicles, and clients'],
    },
    {
      roleFr: 'Administration & Paie',
      roleEn: 'Admin & Back-Office',
      titleFr: 'Factures vérifiées et paie hebdomadaire exacte',
      titleEn: 'Verified bills and dispute-free weekly payroll',
      pointsFr: ['Approuvez ou rejetez (avec motif) les factures Travaux, Essence et Pont/Péage', 'Feuilles hebdomadaires (Fin − Début) − Pause verrouillées après révision', 'Exports CSV Jobs & Factures prêts pour votre comptabilité'],
      pointsEn: ['Approve or reject (with required reason) Job, Gas, and Pont/Péage bills', 'Exact (End − Start) − Break weekly timesheets locked on review', 'Accounting-ready Jobs CSV & Bills CSV downloads plus print views'],
    },
    {
      roleFr: 'Chauffeurs (Mobile)',
      roleEn: 'Drivers (Mobile PWA)',
      titleFr: 'Une interface mobile conçue pour la cabine',
      titleEn: 'A mobile experience built for the cab',
      pointsFr: ['Bouton 56px guidé en 5 étapes : Accepter → En route → Arrivé → En cours → Terminé', 'Navigation Google Maps en 1 touche et puces Trajet / Travail', 'Capture photo/PDF des reçus et soumission de la semaine en un clic'],
      pointsEn: ['56px guided 5-step flow: Accept → En route → Arrived → Working → Completed', 'One-tap Google Maps navigation plus live Travel / Work hour chips', 'Camera/PDF receipt uploads and tap-to-edit weekly timesheet submission'],
    },
    {
      roleFr: 'Clients, Direction & Audit',
      roleEn: 'Clients & Executives',
      titleFr: 'Transparence client et gouvernance complète',
      titleEn: 'Client self-service and full governance',
      pointsFr: ['Portail Client isolé pour soumettre et suivre les demandes en direct', 'Rôle Report Viewer lecture seule (Rapports + Carte en direct uniquement)', 'Isolation stricte MySQL, hiérarchie 6 rôles et journal d’audit immuable'],
      pointsEn: ['Isolated Client Portal to submit service requests and track live updates', 'Read-only Report Viewer role (Reports + Live Map only)', 'Strict MySQL tenant isolation, 6-role RBAC hierarchy, and immutable audit trail'],
    },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-white text-zinc-800">
      <section className="bg-[#0F172A] text-white pt-32 pb-16 px-6 border-b border-white/10">
        <div className="max-w-5xl mx-auto text-center space-y-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
            {isFr ? 'Pourquoi choisir DP FleetCore' : 'Why Carriers Switch'}
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            {isFr ? 'Passez du chaos papier à une opération maîtrisée' : 'Move from paper friction to disciplined operations'}
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto">
            {isFr
              ? 'Découvrez comment répartiteurs, chauffeurs, clients et administrateurs remplacent les outils dispersés par une seule plateforme isolée.'
              : 'See how dispatchers, drivers, clients, and back-office administrators replace fragmented tools with one isolated operating system.'}
          </p>
        </div>
      </section>

      <section className="py-16 px-6 max-w-6xl mx-auto w-full space-y-14">
        <div className="grid md:grid-cols-2 gap-6">
          <div className="rounded-2xl border border-zinc-200 bg-zinc-50 p-7 space-y-4">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
              {isFr ? 'Avant · Gestion manuelle' : 'Before · Manual Operations'}
            </div>
            <ul className="space-y-3 text-sm text-zinc-600">
              {beforeItems.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="h-5 w-5 rounded-full border border-zinc-300 text-zinc-500 flex items-center justify-center text-[10px] font-bold shrink-0 mt-0.5">×</span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl border border-zinc-700 bg-[#0F172A] text-white p-7 space-y-4 shadow-xl">
            <div className="text-xs font-bold uppercase tracking-wider text-zinc-400">
              {isFr ? 'Avec DP FleetCore' : 'With DP FleetCore'}
            </div>
            <ul className="space-y-3 text-sm text-zinc-200">
              {afterItems.map((item) => (
                <li key={item} className="flex items-start gap-2.5">
                  <span className="h-5 w-5 rounded-full bg-white text-zinc-900 flex items-center justify-center shrink-0 mt-0.5">
                    <Check className="h-3 w-3" />
                  </span>
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div className="space-y-6">
          <h2 className="text-2xl font-extrabold text-center">
            {isFr ? 'Conçu pour chaque rôle de votre entreprise' : 'Designed for Every Team in Your Company'}
          </h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {roleCards.map((r, i) => (
              <motion.div
                key={r.roleEn}
                initial={{ opacity: 0, y: 18 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true, amount: 0.15 }}
                transition={{ duration: 0.4, delay: i * 0.06, ease: [0.22, 1, 0.36, 1] }}
                whileHover={{ y: -4 }}
                className="rounded-2xl border border-zinc-200 bg-white p-5 space-y-3 hover:border-zinc-700 hover:shadow-md transition-shadow"
              >
                <div className="inline-block px-2.5 py-0.5 rounded-full bg-[#0F172A] text-white text-[10px] font-semibold uppercase tracking-wider">
                  {isFr ? r.roleFr : r.roleEn}
                </div>
                <h3 className="font-bold text-sm leading-snug">{isFr ? r.titleFr : r.titleEn}</h3>
                <ul className="space-y-1.5 text-xs text-zinc-600">
                  {(isFr ? r.pointsFr : r.pointsEn).map((pt) => (
                    <li key={pt} className="flex items-start gap-1.5">
                      <Check className="h-3.5 w-3.5 text-zinc-800 shrink-0 mt-0.5" />
                      <span>{pt}</span>
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>

        <PublicCtaCard />
      </section>

      <PublicFooter />
    </div>
  );
}

// ── 1C. Modules Page (/modules) ────────────────────────────────────────────
export function ModulesPage() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';

  const features = [
    { icon: CalendarRange, fr: 'Répartition en 11 états', en: '11-State Dispatch Board', descFr: 'Cycle complet de demandé à fermé, recherche rapide chauffeur/véhicule, blocage des conflits et contrôle de concurrence.', descEn: 'Full requested-to-closed lifecycle, searchable driver & vehicle selectors, overlap conflict blocks, and optimistic concurrency.' },
    { icon: MessageSquareText, fr: 'Portail client & conversion 1 clic', en: 'Client Portal & 1-Click Job Conversion', descFr: 'Les clients soumettent leurs demandes dans un portail isolé; le répartiteur répond et convertit en travail VF-YYYYMMDD-XXXXXX.', descEn: 'Customers submit service requests in an isolated portal; dispatchers reply and convert to a VF-YYYYMMDD-XXXXXX job in one click.' },
    { icon: Smartphone, fr: 'Portail mobile chauffeur (PWA)', en: 'Mobile-First Driver PWA', descFr: 'Interface cabine 390×844, progression ordonnée en 5 étapes, navigation Google Maps et soumission de reçus photo/PDF.', descEn: 'Cab-ready 390×844 interface with strict 5-step job progression, Google Maps navigation, and camera/PDF receipt uploads.' },
    { icon: FileCheck2, fr: 'Factures Travaux, Essence & Autres', en: 'Job, Gas & Other Bills (Pont/Péage)', descFr: 'Files séparées pour travaux (heure/tonne/voyage), cartes carburant (litres/CAD) et péages avec approbation immuable.', descEn: 'Dedicated review queues for Job Bills (By Hour/Ton/A Voyage), Gas Bills (fuel cards & litres), and Other Bills (Pont/Péage).' },
    { icon: Clock, fr: 'Feuilles de temps hebdomadaires', en: 'Exact Weekly Timesheets', descFr: 'Formule transparente (Fin − Début) − Pause sans déduction cachée, cycle de paie complet et cumul automatique des factures approuvées.', descEn: 'Transparent (End − Start) − Break math with zero hidden deductions, 8-state payroll review, and approved-bill rollups.' },
    { icon: Fuel, fr: 'Opérations Neige Québec', en: 'Quebec Snow Operations', descFr: 'Suivi dédié des routes hivernales, épandage et déneigement liés aux travaux actifs et à votre flotte.', descEn: 'Dedicated winter snow-clearing and salting tracker linked directly to active dispatch jobs and trucks.' },
    { icon: Wrench, fr: 'Entretien & fenêtres de blocage', en: 'Maintenance & Dispatch Locks', descFr: 'Planifiez les réparations avec fenêtre d’indisponibilité : le véhicule est automatiquement bloqué à la répartition jusqu’à complétion.', descEn: 'Schedule preventive or corrective maintenance windows that automatically block vehicle dispatch until marked complete.' },
    { icon: MapPin, fr: 'Carte en direct & coffre documents', en: 'Live Operations Map & Private Vault', descFr: 'Carte MapLibre des chantiers actifs et camions en cour, plus stockage privé sans aucune URL publique (12 Mo max).', descEn: 'MapLibre live map plotting job destinations and idle yard trucks, plus private authenticated document storage (12 MB max).' },
    { icon: BarChart3, fr: 'Rapports, CSV & 6 rôles RBAC', en: 'KPI Reports, CSV Exports & 6-Role RBAC', descFr: 'Indicateurs filtrés par dates, exports CSV sécurisés, vue impression, rôle lecture seule et surcharges auditées Super Admin.', descEn: 'Date-filtered KPI tiles, formula-safe Jobs & Bills CSV exports, print view, read-only Report Viewer, and Super Admin overrides.' },
  ];

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 text-zinc-800">
      <section className="bg-[#0F172A] text-white pt-32 pb-16 px-6 border-b border-white/10">
        <div className="max-w-5xl mx-auto text-center space-y-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
            {isFr ? 'Suite complète' : 'Complete Operations Suite'}
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            {isFr ? '9 modules intégrés pour gérer votre flotte' : '9 Integrated Modules for Modern Trucking'}
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto">
            {isFr
              ? 'Chaque module est connecté à votre espace entreprise isolé dans MySQL 8 — avec sécurité RBAC serveur et zéro outil dispersé.'
              : 'Every module shares your isolated company MySQL 8 workspace — with server-enforced 6-role RBAC and zero fragmented tools.'}
          </p>
        </div>
      </section>

      <section className="py-16 px-6 max-w-7xl mx-auto w-full space-y-12">
        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f, i) => (
            <motion.div
              key={f.en}
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.4, delay: (i % 3) * 0.06, ease: [0.22, 1, 0.36, 1] }}
              whileHover={{ y: -4 }}
              className="rounded-2xl border border-zinc-200 bg-white p-6 space-y-3 hover:border-zinc-700 hover:shadow-lg transition-shadow"
            >
              <div className="h-10 w-10 rounded-xl bg-[#0F172A] text-white flex items-center justify-center">
                <f.icon className="h-5 w-5" />
              </div>
              <h2 className="font-bold text-sm">{isFr ? f.fr : f.en}</h2>
              <p className="text-xs text-zinc-600 leading-relaxed">{isFr ? f.descFr : f.descEn}</p>
            </motion.div>
          ))}
        </div>

        <PublicCtaCard />
      </section>

      <PublicFooter />
    </div>
  );
}

// ── 1D. How It Works Page (/how-it-works) ──────────────────────────────────
export function HowItWorksPage() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';

  const steps = isFr
    ? [
        { title: 'Demande d’accès entreprise', desc: 'Remplissez le formulaire public avec les informations de votre flotte et votre administrateur principal.' },
        { title: 'Vérification & approbation plateforme', desc: 'Vérifiez votre courriel; notre administrateur plateforme examine et approuve votre espace dédié.' },
        { title: 'Activation sécurisée du compte', desc: 'Utilisez votre lien d’activation à usage unique pour créer votre mot de passe et accéder à votre espace.' },
        { title: 'Configuration flotte & équipe', desc: 'Ajoutez vos camions, clients, répartiteurs, lecteurs de rapports et chauffeurs (avec accès mobile instantané).' },
        { title: 'Opérations en direct', desc: 'Gérez le portail client, la répartition en 11 états, les reçus photo/PDF, les feuilles hebdomadaires, la carte en direct et les exports CSV.' },
      ]
    : [
        { title: 'Submit Company Access Request', desc: 'Complete the public access request with your company details, fleet profile, and proposed Company Owner.' },
        { title: 'Email Verification & Platform Review', desc: 'Verify your email address; our Platform Super Administrator reviews and approves your isolated workspace.' },
        { title: 'Secure Single-Use Activation', desc: 'Receive your one-time activation link, set a strong password, and enter your dedicated tenant URL.' },
        { title: 'Guided Fleet & Team Setup', desc: 'Add trucks, clients, dispatchers, report viewers, and drivers (with instant Mobile PWA credentials).' },
        { title: 'Run Live Operations', desc: 'Operate Client Portal requests, 11-state dispatch, Driver PWA, bills, weekly timesheets, Live Map, and formula-safe CSV exports.' },
      ];

  return (
    <div className="min-h-screen flex flex-col bg-white text-zinc-800">
      <section className="bg-[#0F172A] text-white pt-32 pb-16 px-6 border-b border-white/10">
        <div className="max-w-5xl mx-auto text-center space-y-4">
          <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-zinc-400">
            {isFr ? 'Déploiement maîtrisé' : 'Controlled Onboarding'}
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight">
            {isFr ? 'Comment démarrer en 5 étapes' : 'How to Get Started in 5 Steps'}
          </h1>
          <p className="text-sm sm:text-base text-zinc-400 max-w-2xl mx-auto">
            {isFr
              ? 'Chaque entreprise est vérifiée avant l’accès afin de garantir la sécurité, l’isolation des données et un démarrage structuré.'
              : 'Every carrier is reviewed before activation so your workspace launches with strict tenant isolation and clean configuration.'}
          </p>
        </div>
      </section>

      <section className="py-16 px-6 max-w-5xl mx-auto w-full space-y-12">
        <div className="space-y-4">
          {steps.map((s, idx) => (
            <motion.div
              key={s.title}
              initial={{ opacity: 0, x: -16 }}
              whileInView={{ opacity: 1, x: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.4, delay: idx * 0.07, ease: [0.22, 1, 0.36, 1] }}
              whileHover={{ x: 4 }}
              className="rounded-2xl border border-zinc-200 bg-zinc-50 p-6 flex items-start gap-4 hover:border-zinc-400 transition-colors"
            >
              <div className="h-9 w-9 rounded-full bg-[#0F172A] text-white text-sm font-bold flex items-center justify-center shrink-0">
                {idx + 1}
              </div>
              <div className="space-y-1">
                <h2 className="font-bold text-base">{s.title}</h2>
                <p className="text-xs sm:text-sm text-zinc-600 leading-relaxed">{s.desc}</p>
              </div>
            </motion.div>
          ))}
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-6 space-y-3">
          <div className="text-xs font-bold uppercase tracking-wider text-zinc-500">
            {isFr ? 'Cycle opérationnel quotidien intégré' : 'Integrated Daily Operations Loop'}
          </div>
          <div className="grid sm:grid-cols-5 gap-2.5 text-xs">
            {(isFr
              ? ['1. Portail Client', '2. Dispatch 11 états', '3. Mobile 5 étapes', '4. Factures & Paie', '5. Carte & CSV']
              : ['1. Client Portal', '2. 11-State Dispatch', '3. 5-Step Driver PWA', '4. Bills & Payroll', '5. Live Map & CSV']
            ).map((stage) => (
              <div key={stage} className="rounded-xl bg-zinc-50 border border-zinc-200 px-3 py-2.5 font-semibold text-zinc-800 text-center">
                {stage}
              </div>
            ))}
          </div>
        </div>

        <PublicCtaCard />
      </section>

      <PublicFooter />
    </div>
  );
}

// ── 2. Company Access Request Form (/request-access) ───────────────────────
export function RequestAccessPage() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [legalName, setLegalName] = useState('');
  const [tradingName, setTradingName] = useState('');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [country, setCountry] = useState('CA');
  const [provinceOrState, setProvinceOrState] = useState('QC');
  const [city, setCity] = useState('');
  const [companyEmail, setCompanyEmail] = useState('');
  const [companyPhone, setCompanyPhone] = useState('');
  const [trucks, setTrucks] = useState(10);
  const [drivers, setDrivers] = useState(12);
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [ownerEmail, setOwnerEmail] = useState('');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{
    applicationReference: string;
    status: string;
    emailDeliveryStatus: string;
    devVerificationToken?: string;
  } | null>(null);
  const [verified, setVerified] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      const res = await apiFetch<NonNullable<typeof result>>('/api/v1/public/company-applications', {
        method: 'POST',
        body: JSON.stringify({
          legalName,
          tradingName: tradingName || null,
          registrationNumber: registrationNumber || null,
          country,
          provinceOrState,
          city: city || null,
          companyEmail,
          companyPhone,
          fleetInformation: { trucks, drivers, officeStaff: 2, locations: 1, activities: ['Bulk Hauling'], regions: [provinceOrState] },
          proposedOwnerFirstName: firstName,
          proposedOwnerLastName: lastName,
          proposedOwnerEmail: ownerEmail,
          proposedOwnerPhone: ownerPhone,
          preferredLanguage: locale,
          consentAccepted: consent,
        }),
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function verifyDevToken() {
    if (!result?.devVerificationToken) return;
    await apiFetch('/api/v1/public/company-applications/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: result.devVerificationToken }),
    });
    setVerified(true);
  }

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-700/20 focus:border-zinc-700 transition';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-zinc-800">
      <section className="bg-[#0F172A] text-white pt-32 pb-14 px-6 border-b border-white/10">
        <div className="max-w-5xl mx-auto space-y-2.5">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            {isFr ? 'Demande d’accès entreprise' : 'Request Company Access'}
          </h1>
          <p className="text-sm text-zinc-300 max-w-2xl">
            {isFr
              ? 'Chaque demande est vérifiée par courriel puis approuvée par l’administrateur de la plateforme afin de garantir un espace entreprise isolé.'
              : 'Every company request goes through email verification and platform review before your isolated workspace is provisioned.'}
          </p>
        </div>
      </section>

      <main className="max-w-5xl mx-auto w-full px-6 py-10 grid lg:grid-cols-12 gap-8 items-start">
        {/* Left Info Rail */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="rounded-3xl border border-zinc-200 bg-white p-6 space-y-4 shadow-sm">
            <h2 className="text-sm font-bold text-zinc-900">
              {isFr ? 'Ce qui se passe ensuite' : 'What Happens Next'}
            </h2>
            <ol className="space-y-3 text-xs text-zinc-600">
              {[
                isFr ? 'Soumission de votre demande et génération d’une référence unique' : 'Your request is recorded with a unique tracking reference',
                isFr ? 'Vérification de votre adresse courriel' : 'Verify your email address using the verification step',
                isFr ? 'Révision et approbation par l’administrateur plateforme' : 'Platform administrator reviews and approves your carrier',
                isFr ? 'Lien d’activation unique pour lancer votre espace entreprise' : 'Receive a single-use activation link to launch your workspace',
              ].map((step, i) => (
                <li key={step} className="flex items-start gap-2.5">
                  <span className="h-5 w-5 rounded-full bg-[#0F172A] text-white text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5">
                    {i + 1}
                  </span>
                  <span className="leading-relaxed">{step}</span>
                </li>
              ))}
            </ol>
            <div className="pt-3 border-t border-zinc-100 text-[11px] text-zinc-500 flex items-center justify-between">
              <span>{isFr ? 'Déjà soumis ?' : 'Already applied?'}</span>
              <Link to="/application-status" className="font-semibold text-zinc-900 hover:underline">
                {isFr ? 'Suivre le statut →' : 'Track status →'}
              </Link>
            </div>
          </div>
        </aside>

        {/* Right Form / Verification Card */}
        <div className="lg:col-span-8">
          {result ? (
            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              className="rounded-3xl border border-zinc-200 bg-white p-7 sm:p-8 space-y-6 shadow-md"
            >
              <div className="flex items-start gap-3">
                <div className="h-11 w-11 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-lg font-extrabold text-zinc-900">
                    {isFr ? 'Demande enregistrée avec succès' : 'Application Submitted Successfully'}
                  </h2>
                  <p className="text-xs text-zinc-600">
                    {isFr
                      ? 'Conservez votre numéro de référence pour suivre la révision de votre dossier.'
                      : 'Save your application reference below to track review progress and activation.'}
                  </p>
                </div>
              </div>

              <div className="rounded-2xl bg-zinc-50 border border-zinc-200 p-5 grid sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    {isFr ? 'Référence' : 'Reference'}
                  </div>
                  <div className="mt-1 font-mono font-bold text-zinc-900 text-sm">{result.applicationReference}</div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    {isFr ? 'Statut actuel' : 'Current Status'}
                  </div>
                  <div className="mt-1">
                    <span className={`inline-block px-2.5 py-0.5 rounded-full font-mono text-[11px] font-semibold ${verified ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}`}>
                      {verified ? 'PENDING_REVIEW' : result.status}
                    </span>
                  </div>
                </div>
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500 font-semibold">
                    {isFr ? 'Notification' : 'Email Delivery'}
                  </div>
                  <div className="mt-1 font-medium text-zinc-700">{result.emailDeliveryStatus}</div>
                </div>
              </div>

              {result.devVerificationToken && !verified && (
                <div className="rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs text-zinc-600">
                    <strong className="text-zinc-900">{isFr ? 'Étape suivante : Vérification courriel' : 'Next step: Verify your email'}</strong>
                    <div>{isFr ? 'Confirmez votre courriel pour envoyer la demande en révision.' : 'Confirm your email to move your application into Platform Review.'}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void verifyDevToken()}
                    className="px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-zinc-700 text-white text-xs font-semibold cursor-pointer shrink-0 transition"
                  >
                    {isFr ? 'Vérifier mon courriel' : 'Verify Email Now'}
                  </button>
                </div>
              )}

              {verified && (
                <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-800 font-medium flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0" />
                  <span>
                    {isFr
                      ? 'Courriel vérifié ! Votre demande est maintenant en attente de révision par l’administrateur plateforme.'
                      : 'Email verified! Your application is now in PENDING_REVIEW for the Platform Administrator.'}
                  </span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-zinc-100">
                <Link
                  to={`/application-status?ref=${result.applicationReference}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-zinc-700 text-white text-xs font-semibold transition"
                >
                  {isFr ? 'Suivre le statut de ma demande' : 'Track Application Status'} <ArrowRight className="h-3.5 w-3.5" />
                </Link>
                <Link to="/" className="text-xs font-medium text-zinc-500 hover:text-zinc-900">
                  {isFr ? 'Retour à l’accueil' : 'Back to Home'}
                </Link>
              </div>
            </motion.div>
          ) : (
            <form onSubmit={handleSubmit} className="rounded-3xl border border-zinc-200 bg-white p-6 sm:p-8 space-y-7 text-xs shadow-sm">
              <div className="space-y-4">
                <div className="flex items-center gap-2.5 border-b border-zinc-100 pb-3">
                  <span className="px-2 py-0.5 rounded-md bg-[#0F172A] text-white font-mono text-[10px] font-bold">01</span>
                  <h2 className="text-sm font-bold text-zinc-900">{isFr ? 'Informations de l’entreprise' : 'Company Information'}</h2>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Raison sociale *' : 'Legal company name *'}</label><input required placeholder="e.g. Transport Nord-Sud Inc." value={legalName} onChange={(e) => setLegalName(e.target.value)} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Nom commercial' : 'Trading name'}</label><input placeholder="Optional DBA" value={tradingName} onChange={(e) => setTradingName(e.target.value)} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'NEQ / No d’immatriculation' : 'Business registration #'}</label><input placeholder="NEQ / USDOT" value={registrationNumber} onChange={(e) => setRegistrationNumber(e.target.value)} className={inputCls} /></div>
                  <div>
                    <label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Pays / Province' : 'Country / Province'}</label>
                    <div className="flex gap-2">
                      <select value={country} onChange={(e) => setCountry(e.target.value)} className="px-3 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-900 focus:outline-none focus:ring-2 focus:ring-zinc-700/20"><option value="CA">CA</option><option value="US">US</option></select>
                      <input value={provinceOrState} onChange={(e) => setProvinceOrState(e.target.value)} className={inputCls} />
                    </div>
                  </div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Ville' : 'City'}</label><input placeholder="Montréal" value={city} onChange={(e) => setCity(e.target.value)} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Courriel entreprise *' : 'Company email *'}</label><input type="email" required placeholder="dispatch@company.ca" value={companyEmail} onChange={(e) => setCompanyEmail(e.target.value)} className={inputCls} /></div>
                  <div className="sm:col-span-2"><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Téléphone entreprise *' : 'Company phone *'}</label><input required placeholder="+1 514 555 0100" value={companyPhone} onChange={(e) => setCompanyPhone(e.target.value)} className={inputCls} /></div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2.5 border-b border-zinc-100 pb-3">
                  <span className="px-2 py-0.5 rounded-md bg-[#0F172A] text-white font-mono text-[10px] font-bold">02</span>
                  <h2 className="text-sm font-bold text-zinc-900">{isFr ? 'Profil de la flotte' : 'Fleet Profile'}</h2>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Nombre de camions *' : 'Number of trucks *'}</label><input type="number" min={1} required value={trucks} onChange={(e) => setTrucks(Number(e.target.value))} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Nombre de chauffeurs *' : 'Number of drivers *'}</label><input type="number" min={1} required value={drivers} onChange={(e) => setDrivers(Number(e.target.value))} className={inputCls} /></div>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2.5 border-b border-zinc-100 pb-3">
                  <span className="px-2 py-0.5 rounded-md bg-[#0F172A] text-white font-mono text-[10px] font-bold">03</span>
                  <h2 className="text-sm font-bold text-zinc-900">{isFr ? 'Administrateur entreprise proposé' : 'Proposed Company Owner'}</h2>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Prénom *' : 'First name *'}</label><input required value={firstName} onChange={(e) => setFirstName(e.target.value)} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Nom *' : 'Last name *'}</label><input required value={lastName} onChange={(e) => setLastName(e.target.value)} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Courriel administrateur *' : 'Owner email *'}</label><input type="email" required value={ownerEmail} onChange={(e) => setOwnerEmail(e.target.value)} className={inputCls} /></div>
                  <div><label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Téléphone *' : 'Phone *'}</label><input required value={ownerPhone} onChange={(e) => setOwnerPhone(e.target.value)} className={inputCls} /></div>
                </div>
              </div>

              <label className="flex items-start gap-2.5 rounded-2xl bg-zinc-50 border border-zinc-200 p-4 cursor-pointer text-zinc-600">
                <input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 accent-zinc-800" />
                <span className="leading-relaxed">{isFr ? 'J’accepte les conditions d’utilisation, la politique de confidentialité et je confirme l’exactitude des informations fournies.' : 'I accept the Terms of Service and Privacy Policy and confirm the accuracy of the submitted information.'}</span>
              </label>

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-3 text-red-700 font-medium">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3.5 rounded-xl bg-[#0F172A] hover:bg-zinc-700 text-white text-sm font-semibold cursor-pointer disabled:opacity-50 shadow-sm transition flex items-center justify-center gap-2"
              >
                <span>{submitting ? '…' : isFr ? 'Soumettre la demande d’accès' : 'Submit Company Access Request'}</span>
                {!submitting && <ArrowRight className="h-4 w-4" />}
              </button>
            </form>
          )}
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}

// ── 3. Application Status Tracking Page (/application-status) ──────────────
export function ApplicationStatusPage() {
  const { locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [params] = useSearchParams();
  const [ref, setRef] = useState(params.get('ref') ?? '');
  const [email, setEmail] = useState('');
  const [statusData, setStatusData] = useState<{
    applicationReference: string;
    companyName: string;
    status: string;
    submittedAt: string;
    applicantMessage: string | null;
    additionalInfoRequested: string | null;
    activationStatus?: 'AVAILABLE' | 'ALREADY_REVEALED' | 'ACTIVATED' | 'EXPIRED' | null;
    timeline: Array<{ toStatus: string; at: string }>;
  } | null>(null);
  const [claimedKey, setClaimedKey] = useState<{ activationKey: string; activationLink: string } | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [copiedKey, setCopiedKey] = useState(false);
  const [infoResp, setInfoResp] = useState('');
  const [error, setError] = useState<string | null>(null);

  async function lookup(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setClaimedKey(null);
    setCopiedKey(false);
    try {
      const data = await apiFetch<NonNullable<typeof statusData>>(
        `/api/v1/public/company-applications/status?ref=${encodeURIComponent(ref)}&email=${encodeURIComponent(email)}`,
      );
      setStatusData(data);
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}` : 'Lookup failed');
    }
  }

  async function revealOneTimeKey() {
    if (!statusData) return;
    setError(null);
    setClaiming(true);
    try {
      const res = await apiFetch<{ activationKey: string; activationLink: string }>(
        '/api/v1/public/company-applications/claim-activation-key',
        {
          method: 'POST',
          body: JSON.stringify({ applicationReference: statusData.applicationReference, email }),
        },
      );
      setClaimedKey(res);
      setStatusData((prev) => (prev ? { ...prev, activationStatus: 'ALREADY_REVEALED' } : prev));
    } catch (err) {
      setError(
        err instanceof ApiClientError && err.code === 'ACTIVATION_KEY_ALREADY_REVEALED'
          ? isFr
            ? 'Votre clé d’activation unique a déjà été affichée. Contactez l’administrateur pour en obtenir une nouvelle.'
            : 'Your one-time activation key has already been revealed. Please contact the administrator for a new key.'
          : err instanceof ApiClientError
            ? err.code
            : 'Failed to retrieve activation key',
      );
    } finally {
      setClaiming(false);
    }
  }

  async function submitAdditional(e: FormEvent) {
    e.preventDefault();
    if (!statusData) return;
    await apiFetch('/api/v1/public/company-applications/additional-information', {
      method: 'POST',
      body: JSON.stringify({ applicationReference: statusData.applicationReference, email, response: infoResp }),
    });
    setInfoResp('');
    const refreshed = await apiFetch<NonNullable<typeof statusData>>(
      `/api/v1/public/company-applications/status?ref=${encodeURIComponent(ref)}&email=${encodeURIComponent(email)}`,
    );
    setStatusData(refreshed);
  }

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-700/20 focus:border-zinc-700 transition';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-zinc-800">
      <section className="bg-[#0F172A] text-white pt-32 pb-14 px-6 border-b border-white/10">
        <div className="max-w-xl mx-auto text-center space-y-2.5">
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight">
            {isFr ? 'Suivi de demande d’accès' : 'Application Status'}
          </h1>
          <p className="text-sm text-zinc-300">
            {isFr
              ? 'Entrez votre numéro de référence et votre courriel pour consulter l’état de votre dossier.'
              : 'Enter your application reference and applicant email to check real-time review status.'}
          </p>
        </div>
      </section>

      <main className="max-w-xl mx-auto w-full px-6 py-10 space-y-6">
        <form onSubmit={lookup} className="rounded-3xl border border-zinc-200 bg-white p-6 sm:p-7 space-y-4 text-xs shadow-sm">
          <div>
            <label className="block mb-1.5 font-semibold text-zinc-700">
              {isFr ? 'Numéro de référence (ex: VF-APP-2026-000001)' : 'Application reference (e.g. VF-APP-2026-000001)'}
            </label>
            <input required placeholder="VF-APP-2026-000001" value={ref} onChange={(e) => setRef(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="block mb-1.5 font-semibold text-zinc-700">
              {isFr ? 'Courriel du demandeur' : 'Applicant email'}
            </label>
            <input type="email" required placeholder="owner@company.ca" value={email} onChange={(e) => setEmail(e.target.value)} className={inputCls} />
          </div>
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-red-700 font-medium">
              {error}
            </div>
          )}
          <button type="submit" className="w-full py-3 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] text-xs font-bold flex items-center justify-center gap-2 cursor-pointer transition shadow-sm">
            <Search className="h-4 w-4" /> {isFr ? 'Vérifier le statut' : 'Check Application Status'}
          </button>
        </form>

        <div className="rounded-3xl border border-zinc-200 bg-white p-5 space-y-3 text-xs shadow-xs">
          <div className="font-bold text-zinc-900">
            {isFr ? 'Étapes d’approbation DP FleetCore' : 'DP FleetCore Review Stages'}
          </div>
          <div className="grid sm:grid-cols-2 gap-2.5 text-[11px] text-zinc-600">
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3">
              <div className="font-mono font-bold text-zinc-800">PENDING_EMAIL_VERIFICATION</div>
              <div className="mt-0.5">{isFr ? 'Confirmez votre courriel après soumission.' : 'Confirm your email address after submitting.'}</div>
            </div>
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3">
              <div className="font-mono font-bold text-zinc-800">PENDING_REVIEW</div>
              <div className="mt-0.5">{isFr ? 'En cours d’examen par le Super Admin plateforme.' : 'Under review by the Platform Super Admin.'}</div>
            </div>
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3">
              <div className="font-mono font-bold text-emerald-700">APPROVED</div>
              <div className="mt-0.5">{isFr ? 'Lien d’activation unique prêt pour votre espace.' : 'Single-use activation link issued for your workspace.'}</div>
            </div>
            <div className="rounded-xl bg-zinc-50 border border-zinc-200 p-3">
              <div className="font-mono font-bold text-zinc-800">ACTIVATED</div>
              <div className="mt-0.5">{isFr ? 'Espace entreprise actif — connectez-vous sur /login.' : 'Company workspace live — sign in at /login.'}</div>
            </div>
          </div>
        </div>

        {statusData && (
          <motion.div
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-3xl border border-zinc-200 bg-white p-6 sm:p-7 space-y-5 text-xs shadow-sm"
          >
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-100 pb-4">
              <div>
                <div className="font-extrabold text-base text-zinc-900">{statusData.companyName}</div>
                <div className="font-mono text-zinc-500 mt-0.5">{statusData.applicationReference}</div>
              </div>
              <span className="px-3 py-1 rounded-full bg-zinc-100 border border-zinc-200 text-zinc-800 font-mono text-[11px] font-bold">
                {statusData.status}
              </span>
            </div>

            {statusData.applicantMessage && (
              <div className="p-4 rounded-2xl bg-zinc-50 border border-zinc-200 text-zinc-700 leading-relaxed">
                {statusData.applicantMessage}
              </div>
            )}

            {/* One-Time Activation Key Claim / Status Section */}
            {statusData.status === 'APPROVED' && (
              <div className="space-y-3">
                {claimedKey ? (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-900 text-xs">
                        {isFr ? 'Votre clé d’activation unique (affichée une seule fois)' : 'Your One-Time Activation Key (Shown Once Only)'}
                      </span>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold">
                        {isFr ? 'USAGE UNIQUE' : 'ONE-TIME'}
                      </span>
                    </div>
                    <div className="p-3 rounded-xl bg-white border border-emerald-200 font-mono text-[11px] break-all text-slate-900 select-all">
                      {claimedKey.activationKey}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          void navigator.clipboard.writeText(claimedKey.activationKey);
                          setCopiedKey(true);
                          setTimeout(() => setCopiedKey(false), 2500);
                        }}
                        className="px-3.5 py-2 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100 text-emerald-900 font-semibold text-xs cursor-pointer transition"
                      >
                        {copiedKey ? (isFr ? '✓ Clé copiée !' : '✓ Key Copied!') : isFr ? 'Copier la clé' : 'Copy Activation Key'}
                      </button>
                      <Link
                        to={`/activate-account?token=${encodeURIComponent(claimedKey.activationKey)}`}
                        className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-zinc-800 text-white font-bold text-xs inline-flex items-center gap-1.5 transition"
                      >
                        <span>{isFr ? 'Activer mon compte maintenant' : 'Activate Account Now'}</span>
                        <ArrowRight className="h-3.5 w-3.5" />
                      </Link>
                    </div>
                    <p className="text-[11px] text-emerald-800">
                      {isFr
                        ? 'Enregistrez cette clé ou cliquez sur « Activer mon compte » maintenant. Si vous la perdez, contactez l’administrateur DP FleetCore pour en émettre une nouvelle.'
                        : 'Save this key or click "Activate Account Now" immediately. If you lose it, contact the DP FleetCore Administrator to issue a new activation key.'}
                    </p>
                  </div>
                ) : statusData.activationStatus === 'AVAILABLE' ? (
                  <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-3">
                    <div className="font-bold text-amber-950 text-xs">
                      {isFr ? 'Clé d’activation prête (révélation unique)' : 'Activation Key Ready (One-Time Reveal)'}
                    </div>
                    <p className="text-[11px] text-amber-900 leading-relaxed">
                      {isFr
                        ? 'Pour votre sécurité, votre clé d’activation ne peut être affichée qu’une seule fois ici. Cliquez ci-dessous lorsque vous êtes prêt à activer votre compte.'
                        : 'For security, your activation key can only be revealed once here. Click below when you are ready to copy it and set your password.'}
                    </p>
                    <button
                      type="button"
                      disabled={claiming}
                      onClick={() => void revealOneTimeKey()}
                      className="w-full py-2.5 px-4 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#0F172A] font-bold text-xs cursor-pointer transition shadow-xs disabled:opacity-50"
                    >
                      {claiming
                        ? isFr ? 'Récupération…' : 'Retrieving…'
                        : isFr ? 'Révéler ma clé d’activation (1 seule fois)' : 'Reveal One-Time Activation Key'}
                    </button>
                  </div>
                ) : statusData.activationStatus === 'ACTIVATED' ? (
                  <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                    <span className="font-semibold text-emerald-900 text-xs">
                      {isFr ? 'Votre espace entreprise est déjà activé !' : 'Your company workspace is already activated!'}
                    </span>
                    <Link
                      to="/login"
                      className="px-4 py-2 rounded-xl bg-[#0F172A] hover:bg-zinc-800 text-white font-bold text-xs inline-flex items-center gap-1.5"
                    >
                      <span>{isFr ? 'Se connecter' : 'Sign In'}</span>
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-amber-50/80 border border-amber-200 space-y-1.5 text-[11px] text-amber-900">
                    <div className="font-bold text-amber-950 text-xs">
                      {isFr ? 'Clé d’activation déjà affichée ou expirée' : 'One-Time Activation Key Already Viewed or Expired'}
                    </div>
                    <p className="leading-relaxed">
                      {isFr
                        ? 'Pour des raisons de sécurité, la clé d’activation ne peut être affichée qu’une seule fois. Si vous avez besoin d’une nouvelle clé, veuillez contacter l’administrateur DP FleetCore afin qu’il en génère une nouvelle.'
                        : 'For security, the activation key can only be displayed once. If you need another activation key, please contact the DP FleetCore Administrator to issue a new key for your company.'}
                    </p>
                  </div>
                )}
              </div>
            )}

            {statusData.status === 'ADDITIONAL_INFORMATION_REQUIRED' && (
              <form onSubmit={submitAdditional} className="space-y-3 p-4 rounded-2xl bg-amber-50/70 border border-amber-200">
                <label className="block font-bold text-amber-900">
                  {isFr ? 'Répondre à la demande d’information :' : 'Submit requested information:'}
                </label>
                <textarea required rows={3} value={infoResp} onChange={(e) => setInfoResp(e.target.value)} className={inputCls} />
                <button type="submit" className="px-4 py-2.5 rounded-xl bg-[#0F172A] hover:bg-zinc-700 text-white font-semibold cursor-pointer transition">
                  {isFr ? 'Envoyer la réponse' : 'Submit Response'}
                </button>
              </form>
            )}

            <div className="space-y-3 pt-1">
              <div className="font-bold text-zinc-900">{isFr ? 'Historique du dossier' : 'Review Timeline'}</div>
              <div className="space-y-2.5 border-l-2 border-zinc-200 pl-4 ml-1.5">
                {statusData.timeline.map((t, i) => (
                  <div key={i} className="relative flex items-center justify-between gap-2 text-[11px]">
                    <span className="absolute -left-[21px] h-2.5 w-2.5 rounded-full bg-zinc-700 ring-4 ring-white" />
                    <span className="font-mono font-semibold text-zinc-800">{t.toStatus}</span>
                    <span className="text-zinc-500">{t.at.slice(0, 19).replace('T', ' ')} UTC</span>
                  </div>
                ))}
              </div>
            </div>
          </motion.div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}

// ── 4. Secure Account Activation Page (/activate-account) ──────────────────
export function ActivateAccountPage() {
  const { setSession, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [token, setToken] = useState(params.get('token') ?? '');
  const [password, setPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleActivate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ accessToken: string; user: AuthUser }>('/api/v1/auth/activate-invitation', {
        method: 'POST',
        body: JSON.stringify({ token, password, preferredLanguage: locale, acceptTerms }),
      });
      setSession(res.accessToken, res.user);
      const slug = res.user.activeCompany?.slug;
      navigate(slug ? `/app/${slug}/onboarding` : '/');
    } catch (err) {
      setError(err instanceof ApiClientError ? `${err.code}: ${err.messageKey}` : 'Activation failed');
    } finally {
      setLoading(false);
    }
  }

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-zinc-700/20 focus:border-zinc-700 transition';

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-zinc-800">
      <section className="bg-[#0F172A] text-white pt-32 pb-14 px-6 border-b border-white/10">
        <div className="max-w-md mx-auto text-center space-y-2.5">
          <h1 className="text-3xl font-extrabold tracking-tight">
            {isFr ? 'Activer votre espace' : 'Activate Your Workspace'}
          </h1>
          <p className="text-sm text-zinc-300">
            {isFr
              ? 'Entrez votre jeton d’activation et définissez votre mot de passe pour démarrer.'
              : 'Enter your one-time activation token and create a secure password to begin.'}
          </p>
        </div>
      </section>

      <main className="max-w-md mx-auto w-full px-6 py-10">
        <form onSubmit={handleActivate} className="rounded-3xl border border-zinc-200 bg-white p-6 sm:p-7 space-y-5 text-xs shadow-sm">
          <div>
            <label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Jeton d’activation' : 'Activation token'}</label>
            <input required placeholder="Paste activation token" value={token} onChange={(e) => setToken(e.target.value)} className={`${inputCls} font-mono`} />
          </div>
          <div>
            <label className="block mb-1.5 font-semibold text-zinc-700">{isFr ? 'Créer un mot de passe (min 8 car.)' : 'Create secure password (min 8 chars)'}</label>
            <input type="password" minLength={8} required placeholder="••••••••••••" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px]">
              <span className={`h-2 w-2 rounded-full ${password.length >= 8 ? 'bg-emerald-600' : 'bg-zinc-300'}`} />
              <span className={password.length >= 8 ? 'text-emerald-700 font-medium' : 'text-zinc-500'}>
                {isFr ? 'Au moins 8 caractères' : 'At least 8 characters'}
              </span>
            </div>
          </div>
          <label className="flex items-start gap-2.5 rounded-2xl bg-zinc-50 border border-zinc-200 p-3.5 cursor-pointer text-zinc-600">
            <input type="checkbox" required checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} className="mt-0.5 accent-zinc-800" />
            <span className="leading-relaxed">{isFr ? 'J’accepte les conditions d’utilisation et la politique de confidentialité.' : 'I accept the Terms of Service and Privacy Policy.'}</span>
          </label>
          {error && (
            <div className="rounded-xl bg-red-50 border border-red-200 px-3.5 py-2.5 text-red-700 font-medium">
              {error}
            </div>
          )}
          <button type="submit" disabled={loading} className="w-full py-3 rounded-xl bg-[#0F172A] hover:bg-zinc-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition shadow-sm">
            {loading ? '…' : isFr ? 'Activer et démarrer l’onboarding' : 'Activate & Start Onboarding'}
          </button>
        </form>
      </main>

      <PublicFooter />
    </div>
  );
}
