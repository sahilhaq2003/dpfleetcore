import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from 'react';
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
  CheckCircle2,
  FileCheck2,
  KeyRound,
  ShieldCheck,
  RefreshCw,
  FileSearch,
  UserPlus,
  ChevronRight,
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
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Forgot Password 3-step wizard state
  type ForgotStep = 'none' | 'email' | 'otp' | 'reset';
  const [forgotStep, setForgotStep] = useState<ForgotStep>('none');
  const [fpEmail, setFpEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [resetToken, setResetToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [fpError, setFpError] = useState<string | null>(null);
  const [fpInfo, setFpInfo] = useState<string | null>(null);
  const [fpLoading, setFpLoading] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);

  useEffect(() => {
    if (resendCooldown <= 0) return;
    const id = window.setInterval(() => {
      setResendCooldown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    return () => window.clearInterval(id);
  }, [resendCooldown]);

  const isFr = locale === 'fr-CA';

  function openForgotPassword() {
    setError(null);
    setSuccessNotice(null);
    setFpError(null);
    setFpInfo(null);
    setFpEmail(email.trim());
    setOtpDigits(['', '', '', '', '', '']);
    setResetToken('');
    setNewPassword('');
    setConfirmPassword('');
    setForgotStep('email');
  }

  function closeForgotPassword() {
    setFpError(null);
    setFpInfo(null);
    setForgotStep('none');
  }

  async function handleRequestOtp(e?: FormEvent) {
    e?.preventDefault();
    const targetEmail = fpEmail.trim().toLowerCase();
    if (!targetEmail) return;
    setFpError(null);
    setFpInfo(null);
    setFpLoading(true);
    try {
      await apiFetch<{ ok: boolean; expiresInMinutes: number }>('/api/v1/auth/forgot-password/request', {
        method: 'POST',
        body: JSON.stringify({ email: targetEmail }),
      });
      setOtpDigits(['', '', '', '', '', '']);
      setResendCooldown(30);
      setForgotStep('otp');
      setFpInfo(
        isFr
          ? `Un code de vérification à 6 chiffres a été envoyé depuis info@dpfleetcore.com vers ${targetEmail}.`
          : `A 6-digit verification code was sent from info@dpfleetcore.com to ${targetEmail}.`,
      );
      window.setTimeout(() => otpInputRefs.current[0]?.focus(), 80);
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'OTP_COOLDOWN') {
        setFpError(isFr ? 'Veuillez patienter 30 secondes avant de renvoyer un code.' : 'Please wait 30 seconds before requesting another code.');
      } else if (err instanceof ApiClientError && err.code === 'EMAIL_DELIVERY_FAILED') {
        setFpError(isFr ? 'Échec de l’envoi du courriel. Réessayez dans un instant.' : 'Unable to send email right now. Please try again in a moment.');
      } else {
        setFpError(isFr ? 'Impossible de traiter votre demande. Vérifiez le courriel.' : 'Could not send reset code. Please check your email address.');
      }
    } finally {
      setFpLoading(false);
    }
  }

  function handleOtpChange(index: number, raw: string) {
    const digit = raw.replace(/\D/g, '').slice(-1);
    const next = [...otpDigits];
    next[index] = digit;
    setOtpDigits(next);
    if (digit && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }
  }

  function handleOtpKeyDown(index: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  }

  function handleOtpPaste(e: ClipboardEvent<HTMLInputElement>) {
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasted) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    for (let i = 0; i < pasted.length; i++) {
      next[i] = pasted[i] ?? '';
    }
    setOtpDigits(next);
    const focusIdx = Math.min(pasted.length, 5);
    otpInputRefs.current[focusIdx]?.focus();
  }

  async function handleVerifyOtp(e: FormEvent) {
    e.preventDefault();
    const code = otpDigits.join('');
    if (code.length !== 6) {
      setFpError(isFr ? 'Veuillez entrer le code complet à 6 chiffres.' : 'Please enter the complete 6-digit verification code.');
      return;
    }
    setFpError(null);
    setFpInfo(null);
    setFpLoading(true);
    try {
      const res = await apiFetch<{ ok: boolean; resetToken: string }>('/api/v1/auth/forgot-password/verify', {
        method: 'POST',
        body: JSON.stringify({ email: fpEmail.trim().toLowerCase(), otp: code }),
      });
      setResetToken(res.resetToken);
      setForgotStep('reset');
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.code === 'OTP_EXPIRED') {
          setFpError(isFr ? 'Ce code a expiré. Demandez un nouveau code.' : 'This code has expired. Please request a new code.');
        } else if (err.code === 'OTP_TOO_MANY_ATTEMPTS') {
          setFpError(isFr ? 'Trop de tentatives. Demandez un nouveau code.' : 'Too many incorrect attempts. Please request a new code.');
        } else {
          setFpError(isFr ? 'Code de vérification invalide. Réessayez.' : 'Invalid verification code. Please check and try again.');
        }
      } else {
        setFpError(isFr ? 'Impossible de vérifier le code.' : 'Unable to verify code.');
      }
    } finally {
      setFpLoading(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (newPassword.length < 8) {
      setFpError(isFr ? 'Le mot de passe doit contenir au moins 8 caractères.' : 'Password must be at least 8 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setFpError(isFr ? 'Les deux mots de passe ne correspondent pas.' : 'Passwords do not match.');
      return;
    }
    setFpError(null);
    setFpLoading(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/v1/auth/forgot-password/reset', {
        method: 'POST',
        body: JSON.stringify({ resetToken, newPassword, confirmPassword }),
      });
      setEmail(fpEmail.trim());
      setPassword('');
      setForgotStep('none');
      setSuccessNotice(
        isFr
          ? 'Mot de passe mis à jour avec succès ! Connectez-vous avec votre nouveau mot de passe.'
          : 'Password updated successfully! You can now sign in with your new password.',
      );
    } catch (err) {
      if (err instanceof ApiClientError && (err.code === 'RESET_TOKEN_EXPIRED' || err.code === 'RESET_TOKEN_INVALID')) {
        setFpError(isFr ? 'Session de réinitialisation expirée. Recommencez.' : 'Reset session expired. Please request a new verification code.');
      } else {
        setFpError(isFr ? 'Impossible de mettre à jour le mot de passe.' : 'Could not update password. Please try again.');
      }
    } finally {
      setFpLoading(false);
    }
  }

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
              className="h-9 w-9 rounded-xl bg-black border border-white/15 text-white flex items-center justify-center shadow"
            >
              <Truck className="h-5 w-5 text-white" />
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
            <div className="h-8 w-8 rounded-lg bg-black text-white flex items-center justify-center">
              <Truck className="h-4 w-4 text-white" />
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

        {/* Center Sign-In / Forgot Password Card */}
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md mx-auto my-8"
        >
          <div className="rounded-3xl border border-zinc-200 bg-white p-7 sm:p-8 shadow-[0_16px_45px_rgba(15,23,42,0.06)] space-y-6">
            {forgotStep === 'none' ? (
              <>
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

                {successNotice && (
                  <div className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-600" />
                    <span>{successNotice}</span>
                  </div>
                )}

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
                    <div className="flex items-center justify-between mb-1.5">
                      <label htmlFor="password" className="block text-xs font-semibold text-zinc-700">
                        {isFr ? 'Mot de passe' : 'Password'}
                      </label>
                      <button
                        type="button"
                        onClick={openForgotPassword}
                        className="text-xs font-semibold text-[#2563EB] hover:text-[#1D4ED8] hover:underline cursor-pointer"
                      >
                        {isFr ? 'Mot de passe oublié ?' : 'Forgot password?'}
                      </button>
                    </div>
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
              </>
            ) : (
              /* 3-Step Forgot Password Flow */
              <div className="space-y-5">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={closeForgotPassword}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-500 hover:text-[#0F172A] cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>{isFr ? 'Retour à la connexion' : 'Back to sign in'}</span>
                  </button>
                  {/* Step indicator */}
                  <div className="flex items-center gap-1.5">
                    {(['email', 'otp', 'reset'] as const).map((s, idx) => {
                      const activeIdx = forgotStep === 'email' ? 0 : forgotStep === 'otp' ? 1 : 2;
                      return (
                        <span
                          key={s}
                          className={`h-1.5 rounded-full transition-all ${
                            idx === activeIdx ? 'w-6 bg-[#2563EB]' : idx < activeIdx ? 'w-2.5 bg-emerald-500' : 'w-2.5 bg-zinc-200'
                          }`}
                        />
                      );
                    })}
                  </div>
                </div>

                {forgotStep === 'email' && (
                  <form onSubmit={handleRequestOtp} className="space-y-4">
                    <div className="space-y-1">
                      <div className="h-10 w-10 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center mb-2">
                        <KeyRound className="h-5 w-5" />
                      </div>
                      <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                        {isFr ? 'Réinitialiser votre mot de passe' : 'Reset your password'}
                      </h2>
                      <p className="text-xs text-zinc-500 leading-relaxed">
                        {isFr
                          ? 'Entrez votre adresse courriel. Nous vous enverrons un code de vérification à 6 chiffres depuis info@dpfleetcore.com.'
                          : 'Enter your account email address. We will send a 6-digit verification code from info@dpfleetcore.com.'}
                      </p>
                    </div>

                    <div>
                      <label htmlFor="fp-email" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                        {isFr ? 'Adresse courriel' : 'Email address'}
                      </label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3" />
                        <input
                          id="fp-email"
                          type="email"
                          required
                          autoFocus
                          value={fpEmail}
                          onChange={(e) => setFpEmail(e.target.value)}
                          placeholder="name@company.com"
                          className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition"
                        />
                      </div>
                    </div>

                    {fpError && (
                      <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{fpError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={fpLoading}
                      className="w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer shadow-sm transition flex items-center justify-center gap-2"
                    >
                      <span>{fpLoading ? (isFr ? 'Envoi du code…' : 'Sending code…') : isFr ? 'Envoyer le code OTP' : 'Send Verification Code'}</span>
                      {!fpLoading && <ArrowRight className="h-4 w-4" />}
                    </button>
                  </form>
                )}

                {forgotStep === 'otp' && (
                  <form onSubmit={handleVerifyOtp} className="space-y-4">
                    <div className="space-y-1">
                      <div className="h-10 w-10 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center mb-2">
                        <ShieldCheck className="h-5 w-5" />
                      </div>
                      <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                        {isFr ? 'Entrez le code de vérification' : 'Enter verification code'}
                      </h2>
                      <p className="text-xs text-zinc-500 leading-relaxed">
                        {fpInfo ||
                          (isFr
                            ? `Code envoyé à ${fpEmail}. Vérifiez votre boîte de réception.`
                            : `We sent a 6-digit code from info@dpfleetcore.com to ${fpEmail}.`)}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {otpDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            otpInputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                          maxLength={1}
                          value={digit}
                          onChange={(e) => handleOtpChange(idx, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          onPaste={handleOtpPaste}
                          className="w-11 h-12 sm:w-12 sm:h-13 text-center font-mono text-lg font-extrabold rounded-xl border border-zinc-200 bg-zinc-50/70 text-[#0F172A] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB] transition"
                        />
                      ))}
                    </div>

                    <div className="flex items-center justify-between text-xs pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setFpError(null);
                          setForgotStep('email');
                        }}
                        className="text-zinc-500 hover:text-zinc-900 font-medium cursor-pointer"
                      >
                        {isFr ? 'Changer de courriel' : 'Change email'}
                      </button>
                      <button
                        type="button"
                        disabled={resendCooldown > 0 || fpLoading}
                        onClick={() => void handleRequestOtp()}
                        className="inline-flex items-center gap-1 font-semibold text-[#2563EB] hover:underline disabled:text-zinc-400 disabled:no-underline cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>
                          {resendCooldown > 0
                            ? `${isFr ? 'Renvoyer dans' : 'Resend in'} ${resendCooldown}s`
                            : isFr
                              ? 'Renvoyer le code'
                              : 'Resend code'}
                        </span>
                      </button>
                    </div>

                    {fpError && (
                      <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{fpError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={fpLoading || otpDigits.join('').length !== 6}
                      className="w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer shadow-sm transition flex items-center justify-center gap-2"
                    >
                      <span>{fpLoading ? (isFr ? 'Vérification…' : 'Verifying…') : isFr ? 'Valider le code' : 'Verify Code'}</span>
                      {!fpLoading && <ArrowRight className="h-4 w-4" />}
                    </button>
                  </form>
                )}

                {forgotStep === 'reset' && (
                  <form onSubmit={handleResetPassword} className="space-y-4">
                    <div className="space-y-1">
                      <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-2">
                        <Lock className="h-5 w-5" />
                      </div>
                      <h2 className="text-xl font-extrabold tracking-tight text-[#0F172A]">
                        {isFr ? 'Créer un nouveau mot de passe' : 'Create new password'}
                      </h2>
                      <p className="text-xs text-zinc-500">
                        {isFr
                          ? 'Votre identité est vérifiée. Choisissez un nouveau mot de passe sécurisé.'
                          : 'Code verified. Choose a strong new password for your account.'}
                      </p>
                    </div>

                    <div>
                      <label htmlFor="fp-new-pass" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                        {isFr ? 'Nouveau mot de passe' : 'New password'}
                      </label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3" />
                        <input
                          id="fp-new-pass"
                          type={showNewPassword ? 'text' : 'password'}
                          required
                          autoFocus
                          minLength={8}
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="••••••••••••"
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPassword((v) => !v)}
                          className="absolute right-3 top-2.5 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    <div>
                      <label htmlFor="fp-confirm-pass" className="block text-xs font-semibold text-zinc-700 mb-1.5">
                        {isFr ? 'Confirmer le nouveau mot de passe' : 'Confirm new password'}
                      </label>
                      <div className="relative">
                        <Lock className="h-4 w-4 text-zinc-400 absolute left-3.5 top-3" />
                        <input
                          id="fp-confirm-pass"
                          type={showConfirmPassword ? 'text' : 'password'}
                          required
                          minLength={8}
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="••••••••••••"
                          className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-zinc-200 bg-zinc-50/70 text-sm text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition"
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPassword((v) => !v)}
                          className="absolute right-3 top-2.5 p-1 text-zinc-400 hover:text-zinc-700 cursor-pointer"
                        >
                          {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                        </button>
                      </div>
                    </div>

                    {/* Live password validation checklist */}
                    <div className="rounded-xl bg-zinc-50 border border-zinc-200/80 p-3 space-y-1.5 text-[11px]">
                      <div className={`flex items-center gap-1.5 font-medium ${newPassword.length >= 8 ? 'text-emerald-700' : 'text-zinc-500'}`}>
                        <CheckCircle2 className={`h-3.5 w-3.5 ${newPassword.length >= 8 ? 'text-emerald-600' : 'text-zinc-300'}`} />
                        <span>{isFr ? 'Au moins 8 caractères' : 'At least 8 characters'}</span>
                      </div>
                      <div
                        className={`flex items-center gap-1.5 font-medium ${
                          confirmPassword.length > 0 && newPassword === confirmPassword ? 'text-emerald-700' : 'text-zinc-500'
                        }`}
                      >
                        <CheckCircle2
                          className={`h-3.5 w-3.5 ${
                            confirmPassword.length > 0 && newPassword === confirmPassword ? 'text-emerald-600' : 'text-zinc-300'
                          }`}
                        />
                        <span>{isFr ? 'Les deux mots de passe correspondent' : 'Passwords match'}</span>
                      </div>
                    </div>

                    {fpError && (
                      <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium">
                        <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                        <span>{fpError}</span>
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={fpLoading || newPassword.length < 8 || newPassword !== confirmPassword}
                      className="w-full py-3 px-4 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-semibold disabled:opacity-50 cursor-pointer shadow-sm transition flex items-center justify-center gap-2"
                    >
                      <span>{fpLoading ? (isFr ? 'Enregistrement…' : 'Updating password…') : isFr ? 'Mettre à jour le mot de passe' : 'Update Password'}</span>
                      {!fpLoading && <Check className="h-4 w-4" />}
                    </button>
                  </form>
                )}
              </div>
            )}
          </div>
        </motion.div>

        {/* Account options for companies that are not signed in yet */}
        <div className="max-w-md w-full mx-auto space-y-3">
          <div className="flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
            <span className="h-px flex-1 bg-zinc-200" />
            {isFr ? 'Pas encore de compte ?' : 'New to DP FleetCore?'}
            <span className="h-px flex-1 bg-zinc-200" />
          </div>

          <Link
            to="/request-access"
            className="group flex items-center gap-3.5 rounded-2xl bg-[#0F172A] hover:bg-[#1E293B] text-white px-4 py-3.5 shadow-md transition hover:-translate-y-0.5"
          >
            <span className="h-10 w-10 shrink-0 rounded-xl bg-[#F59E0B] text-[#0F172A] flex items-center justify-center">
              <UserPlus className="h-5 w-5" />
            </span>
            <span className="min-w-0 flex-1 text-left">
              <span className="block text-sm font-bold">{isFr ? 'Demander l’accès' : 'Request access'}</span>
              <span className="block text-xs text-slate-300">
                {isFr ? 'Ouvrez un espace DP FleetCore pour votre entreprise' : 'Open a DP FleetCore workspace for your company'}
              </span>
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-slate-300 transition-transform group-hover:translate-x-0.5" />
          </Link>

          <div className="grid grid-cols-2 gap-3">
            {[
              {
                to: '/application-status',
                icon: FileSearch,
                title: isFr ? 'Suivre une demande' : 'Track application',
                sub: isFr ? 'Voir le statut de votre demande' : 'Check your request status',
              },
              {
                to: '/activate-account',
                icon: KeyRound,
                title: isFr ? 'Activer un compte' : 'Activate account',
                sub: isFr ? 'Utiliser votre clé d’activation' : 'Use your activation key',
              },
            ].map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="group flex items-center gap-3 rounded-2xl border border-zinc-200 bg-white px-3.5 py-3 shadow-xs transition hover:border-[#2563EB]/40 hover:shadow-md hover:-translate-y-0.5"
              >
                <span className="h-9 w-9 shrink-0 rounded-xl bg-blue-50 text-[#2563EB] flex items-center justify-center">
                  <item.icon className="h-4 w-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-zinc-900 leading-tight">{item.title}</span>
                  <span className="block text-[11px] text-zinc-500 leading-snug">{item.sub}</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-zinc-300 transition group-hover:text-[#2563EB] group-hover:translate-x-0.5" />
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
