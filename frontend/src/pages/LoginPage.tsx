import { useEffect, useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router';
import { motion, AnimatePresence } from 'framer-motion';
import { Truck, Globe, AlertCircle, Eye, EyeOff, ArrowLeft, Check, CheckCircle2, RefreshCw, Download } from 'lucide-react';
import { promptInstall, useInstallPrompt } from '../utils/installPrompt.ts';
import { apiFetch, ApiClientError } from '../services/api/client.ts';
import { useAuthStore, type AuthUser } from '../stores/authStore.ts';
import { LoadingDots, showAuthTransition } from '../components/ui/LoadingDots.tsx';

export function LoginPage() {
  const { user, setSession, locale, setLocale } = useAuthStore();
  const navigate = useNavigate();

  // Already signed in (e.g. opening the installed driver, admin or fleet app, which start on /login):
  // go straight to that user's home screen.
  useEffect(() => {
    if (!user) return;
    if (user.role === 'driver' && user.activeCompany?.slug) {
      navigate(`/app/${user.activeCompany.slug}/driver`, { replace: true });
    } else if (user.isPlatformAdmin && !user.activeCompany) {
      navigate('/platform/dashboard', { replace: true });
    } else if (user.activeCompany?.slug) {
      navigate(`/app/${user.activeCompany.slug}/dashboard`, { replace: true });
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
  const { canInstall } = useInstallPrompt();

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


  const highlights = isFr
    ? [
        'Répartition en direct avec prévention des conflits',
        'Application mobile chauffeur : étapes, reçus et feuilles de temps',
        'Facturation, paie et exports comptables',
      ]
    : [
        'Live dispatch with built-in conflict checks',
        'Driver mobile app for job steps, receipts and timesheets',
        'Billing, payroll and accounting-ready exports',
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
      // Brief "Signing in…" overlay while the workspace opens.
      showAuthTransition('in');
      window.setTimeout(() => showAuthTransition(null), 650);
      setSession(res.accessToken, res.user, res.refreshToken ?? null);
      try {
        // Show the "change your password" and device-permission prompts again on every fresh sign-in.
        sessionStorage.removeItem('dpfc_pw_prompt_dismissed');
        sessionStorage.removeItem('dpfc_perm_prompt_snoozed');
        sessionStorage.removeItem('dpfc_install_prompt_snoozed');
      } catch {
        /* ignore */
      }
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
        const messages: Record<string, [string, string]> = {
          INVALID_CREDENTIALS: ['Courriel ou mot de passe incorrect.', 'Incorrect email or password.'],
          ACCOUNT_LOCKED: [
            'Compte temporairement verrouillé après plusieurs tentatives. Réessayez plus tard.',
            'Account temporarily locked after too many attempts. Please try again later.',
          ],
          COMPANY_SUSPENDED: [
            'L’accès de votre entreprise est suspendu. Contactez votre administrateur.',
            'Your company’s access is suspended. Please contact your administrator.',
          ],
          COMPANY_NOT_ACTIVE: [
            'L’espace de votre entreprise n’est pas encore actif.',
            'Your company workspace is not active yet.',
          ],
        };
        const [fr, en] = messages[err.code] ?? [
          'Connexion impossible. Réessayez dans un instant.',
          'Unable to sign in. Please try again in a moment.',
        ];
        setError(isFr ? fr : en);
      } else {
        setError(isFr ? 'Impossible de joindre le serveur API.' : 'Unable to reach API server.');
      }
    } finally {
      setLoading(false);
    }
  }

  const stepIndex = forgotStep === 'email' ? 0 : forgotStep === 'otp' ? 1 : 2;

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-white text-slate-900">
      {/* Brand panel */}
      <aside className="hidden lg:flex flex-col justify-between bg-[#0F172A] text-white p-12 xl:p-16">
        <div className="flex items-center justify-between">
          <BrandMark dark />
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            {isFr ? 'Site public' : 'Public site'}
          </Link>
        </div>

        <div className="max-w-md space-y-8">
          <div className="space-y-4">
            <h1 className="text-3xl font-semibold tracking-tight leading-snug">
              {isFr ? 'Un cœur. Contrôle total.' : 'One core. Total control.'}
            </h1>
            <p className="text-sm text-slate-400 leading-relaxed">
              {isFr
                ? 'DP FleetCore réunit chauffeurs, répartiteurs et administration sur une seule plateforme.'
                : 'DP FleetCore connects your drivers, dispatchers and back office on a single platform.'}
            </p>
          </div>
          <ul className="space-y-3 border-t border-white/10 pt-6">
            {highlights.map((text) => (
              <li key={text} className="flex items-start gap-3 text-sm text-slate-300">
                <Check className="h-4 w-4 mt-0.5 shrink-0 text-[#60A5FA]" />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-slate-500">
          © {new Date().getFullYear()} Dulan Progiciel (Pvt) Ltd
        </p>
      </aside>

      {/* Sign-in panel (with iOS safe-area insets) */}
      <main
        className="flex flex-col px-6 sm:px-10"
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

        <div className="flex items-center justify-between w-full max-w-sm mx-auto lg:max-w-none">
          <div className="lg:hidden">
            <BrandMark />
          </div>
          <button
            type="button"
            onClick={() => setLocale(isFr ? 'en-CA' : 'fr-CA')}
            className="ml-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-600 hover:bg-slate-50 cursor-pointer transition-colors"
          >
            <Globe className="h-3.5 w-3.5" />
            {isFr ? 'English' : 'Français'}
          </button>
        </div>

        <div className="flex-1 flex items-center">
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3, ease: 'easeOut' }}
            className="w-full max-w-sm mx-auto py-10"
          >
            {forgotStep === 'none' ? (
              <div className="space-y-7">
                <div className="space-y-1.5">
                  <h2 className="text-2xl font-semibold tracking-tight">
                    {isFr ? 'Connexion' : 'Sign in'}
                  </h2>
                  <p className="text-sm text-slate-500">
                    {isFr
                      ? 'Utilisez vos identifiants d’entreprise ou d’administrateur.'
                      : 'Use your company or platform administrator credentials.'}
                  </p>
                </div>

                {successNotice && <Notice tone="success">{successNotice}</Notice>}

                <form onSubmit={handleSubmit} className="space-y-5">
                  <Field id="email" label={isFr ? 'Adresse courriel' : 'Email'}>
                    <input
                      id="email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="name@company.com"
                      className={inputCls}
                    />
                  </Field>

                  <Field
                    id="password"
                    label={isFr ? 'Mot de passe' : 'Password'}
                    action={
                      <button
                        type="button"
                        onClick={openForgotPassword}
                        className="text-xs font-medium text-[#2563EB] hover:text-[#1D4ED8] cursor-pointer"
                      >
                        {isFr ? 'Mot de passe oublié ?' : 'Forgot password?'}
                      </button>
                    }
                  >
                    <PasswordInput
                      id="password"
                      value={password}
                      onChange={setPassword}
                      visible={showPassword}
                      onToggle={() => setShowPassword((v) => !v)}
                      autoComplete="current-password"
                      isFr={isFr}
                    />
                  </Field>

                  <label className="flex items-center gap-2 cursor-pointer text-sm text-slate-600 select-none">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 accent-[#2563EB]"
                    />
                    <span>{isFr ? 'Rester connecté 30 jours' : 'Keep me signed in for 30 days'}</span>
                  </label>

                  <AnimatePresence>
                    {error && (
                      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                        <Notice tone="error">{error}</Notice>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  <button type="submit" disabled={loading} className={primaryBtnCls}>
                    {loading
                      ? <span className="inline-flex items-center gap-2">{isFr ? 'Connexion' : 'Signing in'} <LoadingDots /></span>
                      : isFr ? 'Se connecter' : 'Sign in'}
                  </button>
                </form>
              </div>
            ) : (
              /* 3-step forgot password flow */
              <div className="space-y-7">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={closeForgotPassword}
                    className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    {isFr ? 'Retour' : 'Back to sign in'}
                  </button>
                  <span className="text-xs font-medium text-slate-400">
                    {isFr ? `Étape ${stepIndex + 1} sur 3` : `Step ${stepIndex + 1} of 3`}
                  </span>
                </div>

                {forgotStep === 'email' && (
                  <form onSubmit={handleRequestOtp} className="space-y-5">
                    <StepHeading
                      title={isFr ? 'Réinitialiser le mot de passe' : 'Reset your password'}
                      text={
                        isFr
                          ? 'Entrez votre adresse courriel. Nous vous enverrons un code de vérification à 6 chiffres.'
                          : 'Enter your account email and we’ll send you a 6-digit verification code.'
                      }
                    />
                    <Field id="fp-email" label={isFr ? 'Adresse courriel' : 'Email'}>
                      <input
                        id="fp-email"
                        type="email"
                        required
                        autoFocus
                        value={fpEmail}
                        onChange={(e) => setFpEmail(e.target.value)}
                        placeholder="name@company.com"
                        className={inputCls}
                      />
                    </Field>
                    {fpError && <Notice tone="error">{fpError}</Notice>}
                    <button type="submit" disabled={fpLoading} className={primaryBtnCls}>
                      {fpLoading ? (isFr ? 'Envoi du code…' : 'Sending code…') : isFr ? 'Envoyer le code' : 'Send code'}
                    </button>
                  </form>
                )}

                {forgotStep === 'otp' && (
                  <form onSubmit={handleVerifyOtp} className="space-y-5">
                    <StepHeading
                      title={isFr ? 'Code de vérification' : 'Enter verification code'}
                      text={
                        fpInfo ||
                        (isFr ? `Code envoyé à ${fpEmail}.` : `We sent a 6-digit code to ${fpEmail}.`)
                      }
                    />
                    <div className="flex items-center justify-between gap-2">
                      {otpDigits.map((digit, idx) => (
                        <input
                          key={idx}
                          ref={(el) => {
                            otpInputRefs.current[idx] = el;
                          }}
                          type="text"
                          inputMode="numeric"
                          aria-label={`${isFr ? 'Chiffre' : 'Digit'} ${idx + 1}`}
                          autoComplete={idx === 0 ? 'one-time-code' : 'off'}
                          maxLength={1}
                          value={digit}
                          onChange={(e) => handleOtpChange(idx, e.target.value)}
                          onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                          onPaste={handleOtpPaste}
                          className="w-11 h-12 text-center font-mono text-lg font-semibold rounded-md border border-slate-300 bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition"
                        />
                      ))}
                    </div>
                    <div className="flex items-center justify-between text-sm">
                      <button
                        type="button"
                        onClick={() => {
                          setFpError(null);
                          setForgotStep('email');
                        }}
                        className="text-slate-500 hover:text-slate-900 font-medium cursor-pointer"
                      >
                        {isFr ? 'Changer de courriel' : 'Change email'}
                      </button>
                      <button
                        type="button"
                        disabled={resendCooldown > 0 || fpLoading}
                        onClick={() => void handleRequestOtp()}
                        className="inline-flex items-center gap-1.5 font-medium text-[#2563EB] hover:text-[#1D4ED8] disabled:text-slate-400 disabled:cursor-not-allowed cursor-pointer"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        {resendCooldown > 0
                          ? `${isFr ? 'Renvoyer dans' : 'Resend in'} ${resendCooldown}s`
                          : isFr
                            ? 'Renvoyer le code'
                            : 'Resend code'}
                      </button>
                    </div>
                    {fpError && <Notice tone="error">{fpError}</Notice>}
                    <button type="submit" disabled={fpLoading || otpDigits.join('').length !== 6} className={primaryBtnCls}>
                      {fpLoading ? (isFr ? 'Vérification…' : 'Verifying…') : isFr ? 'Valider le code' : 'Verify code'}
                    </button>
                  </form>
                )}

                {forgotStep === 'reset' && (
                  <form onSubmit={handleResetPassword} className="space-y-5">
                    <StepHeading
                      title={isFr ? 'Nouveau mot de passe' : 'Create a new password'}
                      text={
                        isFr
                          ? 'Votre identité est vérifiée. Choisissez un nouveau mot de passe.'
                          : 'Code verified. Choose a strong new password for your account.'
                      }
                    />
                    <Field id="fp-new-pass" label={isFr ? 'Nouveau mot de passe' : 'New password'}>
                      <PasswordInput
                        id="fp-new-pass"
                        value={newPassword}
                        onChange={setNewPassword}
                        visible={showNewPassword}
                        onToggle={() => setShowNewPassword((v) => !v)}
                        autoComplete="new-password"
                        autoFocus
                        minLength={8}
                        isFr={isFr}
                      />
                    </Field>
                    <Field id="fp-confirm-pass" label={isFr ? 'Confirmer le mot de passe' : 'Confirm new password'}>
                      <PasswordInput
                        id="fp-confirm-pass"
                        value={confirmPassword}
                        onChange={setConfirmPassword}
                        visible={showConfirmPassword}
                        onToggle={() => setShowConfirmPassword((v) => !v)}
                        autoComplete="new-password"
                        minLength={8}
                        isFr={isFr}
                      />
                    </Field>
                    <ul className="space-y-1.5 text-xs">
                      <Requirement met={newPassword.length >= 8}>
                        {isFr ? 'Au moins 8 caractères' : 'At least 8 characters'}
                      </Requirement>
                      <Requirement met={confirmPassword.length > 0 && newPassword === confirmPassword}>
                        {isFr ? 'Les mots de passe correspondent' : 'Passwords match'}
                      </Requirement>
                    </ul>
                    {fpError && <Notice tone="error">{fpError}</Notice>}
                    <button
                      type="submit"
                      disabled={fpLoading || newPassword.length < 8 || newPassword !== confirmPassword}
                      className={primaryBtnCls}
                    >
                      {fpLoading
                        ? isFr ? 'Enregistrement…' : 'Updating password…'
                        : isFr ? 'Mettre à jour le mot de passe' : 'Update password'}
                    </button>
                  </form>
                )}
              </div>
            )}

            {forgotStep === 'none' && canInstall && (
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="mt-6 w-full h-10 px-4 rounded-md border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50 cursor-pointer transition-colors flex items-center justify-center gap-2"
              >
                <Download className="h-4 w-4" />
                {isFr ? 'Installer l’app sur ce téléphone' : 'Install the app on this phone'}
              </button>
            )}

            {forgotStep === 'none' && (
              <div className="mt-10 pt-6 border-t border-slate-200 space-y-3 text-sm">
                <p className="text-slate-600">
                  {isFr ? 'Nouvelle entreprise ?' : 'New to DP FleetCore?'}{' '}
                  <Link to="/request-access" className="font-medium text-[#2563EB] hover:text-[#1D4ED8]">
                    {isFr ? 'Demander l’accès' : 'Request access'}
                  </Link>
                </p>
                <p className="flex flex-wrap gap-x-4 gap-y-1 text-slate-500">
                  <Link to="/application-status" className="hover:text-slate-900">
                    {isFr ? 'Suivre une demande' : 'Track an application'}
                  </Link>
                  <Link to="/activate-account" className="hover:text-slate-900">
                    {isFr ? 'Activer un compte' : 'Activate an account'}
                  </Link>
                  <Link to="/" className="lg:hidden hover:text-slate-900">
                    {isFr ? 'Site public' : 'Public site'}
                  </Link>
                </p>
              </div>
            )}
          </motion.div>
        </div>
      </main>
    </div>
  );
}

const inputCls =
  'w-full h-10 px-3 rounded-md border border-slate-300 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition';

const primaryBtnCls =
  'w-full h-10 px-4 rounded-md bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB]/40 focus-visible:ring-offset-2';

function BrandMark({ dark = false }: { dark?: boolean }) {
  return (
    <Link to="/" className="flex items-center gap-2.5">
      <span className={`h-8 w-8 rounded-md flex items-center justify-center ${dark ? 'bg-white/10' : 'bg-[#0F172A]'}`}>
        <Truck className="h-4 w-4 text-white" />
      </span>
      <span className="leading-tight">
        <span className={`block text-sm font-semibold tracking-wide ${dark ? 'text-white' : 'text-slate-900'}`}>
          DP <span className={dark ? 'text-[#60A5FA]' : 'text-[#2563EB]'}>FleetCore</span>
        </span>
        {dark && <span className="block text-[11px] text-slate-500">by Dulan Progiciel</span>}
      </span>
    </Link>
  );
}

function Field({ id, label, action, children }: { id: string; label: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <label htmlFor={id} className="block text-sm font-medium text-slate-700">
          {label}
        </label>
        {action}
      </div>
      {children}
    </div>
  );
}

function PasswordInput({
  id,
  value,
  onChange,
  visible,
  onToggle,
  autoComplete,
  autoFocus,
  minLength,
  isFr,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  visible: boolean;
  onToggle: () => void;
  autoComplete: string;
  autoFocus?: boolean;
  minLength?: number;
  isFr: boolean;
}) {
  return (
    <div className="relative">
      <input
        id={id}
        type={visible ? 'text' : 'password'}
        required
        autoFocus={autoFocus}
        minLength={minLength}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`${inputCls} pr-10`}
      />
      <button
        type="button"
        onClick={onToggle}
        aria-label={visible ? (isFr ? 'Masquer le mot de passe' : 'Hide password') : isFr ? 'Afficher le mot de passe' : 'Show password'}
        className="absolute inset-y-0 right-0 px-3 flex items-center text-slate-400 hover:text-slate-700 cursor-pointer"
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

function StepHeading({ title, text }: { title: string; text: string }) {
  return (
    <div className="space-y-1.5">
      <h2 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h2>
      <p className="text-sm text-slate-500 leading-relaxed">{text}</p>
    </div>
  );
}

function Notice({ tone, children }: { tone: 'error' | 'success'; children: ReactNode }) {
  const isError = tone === 'error';
  const Icon = isError ? AlertCircle : CheckCircle2;
  return (
    <div
      role={isError ? 'alert' : 'status'}
      className={`flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm ${
        isError ? 'border-red-200 bg-red-50 text-red-700' : 'border-emerald-200 bg-emerald-50 text-emerald-800'
      }`}
    >
      <Icon className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

function Requirement({ met, children }: { met: boolean; children: ReactNode }) {
  return (
    <li className={`flex items-center gap-2 ${met ? 'text-emerald-700' : 'text-slate-500'}`}>
      <Check className={`h-3.5 w-3.5 ${met ? 'text-emerald-600' : 'text-slate-300'}`} />
      <span>{children}</span>
    </li>
  );
}
