import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Truck,
  Lock,
  Mail,
  Globe,
  AlertCircle,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  Smartphone,
  LayoutDashboard,
  Check,
  FileCheck2,
} from 'lucide-react';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { useAuthStore, type AuthUser } from '../stores/authStore.ts';

export function LoginPage() {
  const { user, setSession, locale, setLocale } = useAuthStore();
  const navigate = useNavigate();

  // If a driver is already signed in (e.g., launching the installed iOS/Android PWA), go straight to Driver Dashboard
  useEffect(() => {
    if (user?.role === 'driver' && user.activeCompany?.slug) {
      navigate(`/app/${user.activeCompany.slug}/driver`, { replace: true });
    }
  }, [user, navigate]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isFr = locale === 'fr-CA';

  const highlights = [
    {
      icon: LayoutDashboard,
      titleFr: 'Dispatch & opérations en direct',
      titleEn: 'Live Dispatch & Fleet Control',
      descFr: 'Planification en 11 étapes, prévention des conflits et carte en direct.',
      descEn: '11-state dispatch lifecycle, conflict protection, and live operations map.',
    },
    {
      icon: Smartphone,
      titleFr: 'Portail mobile chauffeur (PWA)',
      titleEn: 'Mobile-First Driver PWA',
      descFr: 'Progression étape par étape, reçus photo et feuilles de temps hebdomadaires.',
      descEn: 'Step-by-step job execution, camera receipts, and weekly timesheets.',
    },
    {
      icon: FileCheck2,
      titleFr: 'Facturation, paie & rapports',
      titleEn: 'Billing, Payroll & Analytics',
      descFr: 'Approbation des reçus, heures exactes et exports CSV prêts pour la comptabilité.',
      descEn: 'Bill verification, exact driver hours, and accounting-ready CSV exports.',
    },
  ];

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ accessToken: string; refreshToken?: string; user: AuthUser }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password, rememberMe }),
      });
      setSession(res.accessToken, res.user, res.refreshToken ?? null);
      if (res.user.isPlatformAdmin) {
        navigate('/platform/dashboard');
      } else if (res.user.activeCompany?.slug) {
        const isDriverOnly = res.user.role === 'driver';
        navigate(isDriverOnly ? `/app/${res.user.activeCompany.slug}/driver` : `/app/${res.user.activeCompany.slug}/dashboard`);
      } else {
        navigate('/');
      }
    } catch (err) {
      if (err instanceof ApiClientError) {
        setError(
          isFr
            ? `Connexion refusée (${err.code}). Vérifiez votre courriel et mot de passe.`
            : `Sign-in failed (${err.code}). Check your email and password.`,
        );
      } else {
        setError(isFr ? 'Impossible de joindre le serveur API.' : 'Unable to reach API server.');
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen grid lg:grid-cols-12 bg-[#F8FAFC] text-[#0F172A]">
      {/* Left Brand Panel (Deep Royal Navy) */}
      <div
        className="hidden lg:flex lg:col-span-5 xl:col-span-6 bg-[#0F172A] text-white p-10 xl:p-14 flex-col justify-between relative overflow-hidden"
        style={{
          backgroundImage:
            'radial-gradient(60% 50% at 20% 15%, rgba(37,99,235,0.22), transparent 70%), radial-gradient(40% 35% at 85% 80%, rgba(245,158,11,0.12), transparent 70%), linear-gradient(to right, rgba(255,255,255,0.03) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.03) 1px, transparent 1px)',
          backgroundSize: '100% 100%, 100% 100%, 44px 44px, 44px 44px',
        }}
      >
        {/* Top Wordmark + Back Link */}
        <div className="relative z-10 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2.5 group">
            <motion.div
              whileHover={{ rotate: -6, scale: 1.06 }}
              className="h-9 w-9 rounded-xl bg-[#2563EB] text-white flex items-center justify-center shadow"
            >
              <Truck className="h-5 w-5" />
            </motion.div>
            <div className="leading-tight">
              <span className="text-base font-extrabold tracking-[0.06em] text-white block">
                DP <span className="text-[#60A5FA]">FLEETCORE</span>
              </span>
              <span className="text-[10px] text-slate-400 font-medium">by Dulan Progiciel (Pvt) Ltd</span>
            </div>
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-medium text-zinc-200 transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isFr ? 'Site public' : 'Public site'}
          </Link>
        </div>

        {/* Center Message + Platform Highlights */}
        <div className="relative z-10 space-y-7 max-w-lg">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45 }}
            className="space-y-3"
          >
            <h1 className="text-3xl xl:text-4xl font-extrabold tracking-tight leading-tight">
              {isFr ? 'Un cœur. Contrôle total.' : 'One Core. Total Control.'}
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              {isFr
                ? 'DP FleetCore réunit chauffeurs, répartiteurs et administration sur une seule plateforme unifiée par Dulan Progiciel.'
                : 'Stop paying for separate dispatching tools and office accounting/admin software. DP FleetCore connects your drivers, dispatchers, and back-office team on one single platform.'}
            </p>
          </motion.div>

          <div className="rounded-2xl bg-[#1E293B]/90 backdrop-blur border border-white/15 p-5 space-y-4 shadow-xl">
            {highlights.map((item) => (
              <div key={item.titleEn} className="flex items-start gap-3.5">
                <div className="h-9 w-9 rounded-xl bg-[#2563EB]/20 border border-[#60A5FA]/30 text-[#60A5FA] flex items-center justify-center shrink-0">
                  <item.icon className="h-4 w-4" />
                </div>
                <div className="space-y-0.5">
                  <div className="font-bold text-xs text-white">
                    {isFr ? item.titleFr : item.titleEn}
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {isFr ? item.descFr : item.descEn}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Bottom Security Guarantees */}
        <div className="relative z-10 flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px] text-zinc-300">
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-white" /> {isFr ? 'Isolation stricte MySQL' : 'Strict MySQL tenant isolation'}</span>
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-white" /> {isFr ? 'RBAC vérifié serveur' : 'Server-enforced RBAC'}</span>
          <span className="inline-flex items-center gap-1.5"><Check className="h-3.5 w-3.5 text-white" /> {isFr ? 'Bilingue FR / EN' : 'Bilingual FR / EN'}</span>
        </div>
      </div>

      {/* Right Sign-In Panel (with iOS Safe-Area Top & Bottom Insets) */}
      <div
        className="lg:col-span-7 xl:col-span-6 flex flex-col justify-between px-6 sm:px-10 relative"
        style={{
          paddingTop: 'calc(env(safe-area-inset-top, 0px) + 20px)',
          paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 20px)',
        }}
      >
        {/* Solid navy iOS status-bar cap on mobile so white clock/battery stay crisp */}
        <div
          aria-hidden="true"
          className="lg:hidden fixed top-0 inset-x-0 z-40 bg-[#0F172A] pointer-events-none"
          style={{ height: 'env(safe-area-inset-top, 0px)' }}
        />
        {/* Top Utility Row */}
        <div className="flex items-center justify-between max-w-md w-full mx-auto">
          <Link to="/" className="lg:hidden flex items-center gap-2">
            <div className="h-8 w-8 rounded-lg bg-[#2563EB] text-white flex items-center justify-center">
              <Truck className="h-4 w-4 text-[#F59E0B]" />
            </div>
            <span className="text-sm font-extrabold tracking-[0.06em] text-[#0F172A]">
              DP <span className="text-[#2563EB] font-bold">FLEETCORE</span>
            </span>
          </Link>
          <div className="hidden lg:block text-xs text-zinc-500">
            {isFr ? 'Nouvelle entreprise ?' : 'New carrier?'}{' '}
            <Link to="/request-access" className="font-semibold text-zinc-900 hover:underline">
              {isFr ? 'Demander l’accès' : 'Request access'}
            </Link>
          </div>
          <motion.button
            type="button"
            whileHover={{ scale: 1.04 }}
            whileTap={{ scale: 0.96 }}
            onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-zinc-200 text-xs font-semibold text-zinc-700 hover:bg-zinc-50 cursor-pointer shadow-xs"
          >
            <Globe className="h-3.5 w-3.5" />
            {isFr ? 'EN' : 'FR'}
          </motion.button>
        </div>

        {/* Center Sign-In Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md mx-auto my-8"
        >
          <div className="rounded-3xl border border-zinc-200 bg-white p-7 sm:p-8 shadow-[0_16px_45px_rgba(15,23,42,0.06)] space-y-6">
            <div className="space-y-1">
              <h2 className="text-2xl font-extrabold tracking-tight text-[#0F172A]">
                {isFr ? 'Connexion à DP FleetCore' : 'Sign in to DP FleetCore'}
              </h2>
              <p className="text-xs text-zinc-500">
                {isFr
                  ? 'Utilisez vos identifiants d’entreprise ou d’administrateur plateforme.'
                  : 'Enter your company or platform administrator credentials.'}
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  {isFr ? 'Adresse courriel' : 'Email address'}
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3" />
                  <input
                    id="email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@company.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="password" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                  {isFr ? 'Mot de passe' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3" />
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-2.5 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs pt-0.5">
                <label className="inline-flex items-center gap-2 cursor-pointer text-slate-600 select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#2563EB]"
                  />
                  <span>{isFr ? 'Se souvenir de moi (30 jours)' : 'Remember me (30 days)'}</span>
                </label>
                <Link to="/application-status" className="text-[#2563EB] hover:underline font-medium">
                  {isFr ? 'Suivre une demande' : 'Check status'}
                </Link>
              </div>

              <AnimatePresence>
                {error && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    role="alert"
                    className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium"
                  >
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <span>{error}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <motion.button
                type="submit"
                disabled={loading}
                whileHover={{ scale: loading ? 1 : 1.01 }}
                whileTap={{ scale: loading ? 1 : 0.99 }}
                className="group w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer shadow-sm transition flex items-center justify-center gap-2"
              >
                <span>{loading ? (isFr ? 'Connexion…' : 'Signing in…') : isFr ? 'Se connecter' : 'Sign in'}</span>
                {!loading && <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />}
              </motion.button>
            </form>
          </div>
        </motion.div>

        {/* Bottom Helpful Links */}
        <div className="max-w-md w-full mx-auto flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500">
          <Link to="/application-status" className="hover:text-zinc-900 font-medium">
            {isFr ? 'Suivre une demande' : 'Track application'}
          </Link>
          <Link to="/activate-account" className="hover:text-zinc-900 font-medium">
            {isFr ? 'Activer un compte' : 'Activate account'}
          </Link>
          <Link to="/request-access" className="hover:text-zinc-900 font-semibold text-zinc-800">
            {isFr ? 'Demander l’accès →' : 'Request access →'}
          </Link>
        </div>
      </div>
    </div>
  );
}
