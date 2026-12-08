import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, CheckCircle2, Eye, EyeOff, KeyRound, ShieldAlert } from 'lucide-react';
import { apiFetch, ApiClientError } from '../../services/api/client.ts';
import { useAuthStore } from '../../stores/authStore.ts';

const input =
  'block w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/20 focus:border-[#2563EB] transition';
const primaryBtn =
  'w-full py-3 px-4 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-sm font-bold disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer transition';

/** The steps a driver follows to replace an administrator-issued password. */
export function changePasswordSteps(isFr: boolean): string[] {
  return isFr
    ? [
        'Ouvrez l’onglet « Profil » dans le menu du bas.',
        'Touchez « Changer le mot de passe », puis « Envoyer le code ».',
        'Entrez le code à 6 chiffres reçu par courriel.',
        'Choisissez un nouveau mot de passe (8 caractères min.) et touchez « Mettre à jour ».',
      ]
    : [
        'Open the Profile tab in the bottom menu.',
        'Tap “Change password”, then “Send verification code”.',
        'Enter the 6-digit code we email to you.',
        'Choose a new password (at least 8 characters) and tap “Update password”.',
      ];
}

/** Marks the signed-in user's password as changed in the local session. */
function markPasswordChanged(): void {
  const { accessToken, user, setSession } = useAuthStore.getState();
  if (accessToken && user) setSession(accessToken, { ...user, mustChangePassword: false });
}

function errorText(err: unknown, isFr: boolean): string {
  const code = err instanceof ApiClientError ? err.code : '';
  const map: Record<string, [string, string]> = {
    OTP_COOLDOWN: ['Patientez 30 secondes avant de demander un nouveau code.', 'Please wait 30 seconds before requesting another code.'],
    EMAIL_DELIVERY_FAILED: ['Impossible d’envoyer le courriel. Réessayez dans un instant.', 'We couldn’t send the email. Please try again in a moment.'],
    NO_EMAIL_ON_ACCOUNT: ['Aucun courriel n’est associé à votre compte. Contactez votre administrateur.', 'There is no email on your account. Please contact your administrator.'],
    OTP_EXPIRED: ['Ce code a expiré. Demandez un nouveau code.', 'This code has expired. Please request a new one.'],
    OTP_TOO_MANY_ATTEMPTS: ['Trop de tentatives. Demandez un nouveau code.', 'Too many incorrect attempts. Please request a new code.'],
    INVALID_OTP: ['Code de vérification incorrect.', 'Incorrect verification code.'],
    SAME_PASSWORD: ['Choisissez un mot de passe différent de l’actuel.', 'Choose a password that is different from your current one.'],
  };
  const pair = map[code] ?? ['Une erreur est survenue. Réessayez.', 'Something went wrong. Please try again.'];
  return isFr ? pair[0] : pair[1];
}

export function ChangePasswordCard({
  isFr,
  open,
  onOpenChange,
  embedded = false,
}: {
  isFr: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Render only the form (no card or open/close header), themed for light and dark — used on the Profile page. */
  embedded?: boolean;
}) {
  // Dark-mode classes only in embedded mode; the driver app's card stays white.
  const dk = (cls: string) => (embedded ? ` ${cls}` : '');
  const inputCls = input + dk('dark:bg-[var(--bg)] dark:border-[var(--border)] dark:text-[var(--text)]');
  const labelCls = 'block text-xs font-semibold text-zinc-700' + dk('dark:text-[var(--text)]');
  const helpCls = 'text-xs text-zinc-600 leading-relaxed' + dk('dark:text-[var(--text-muted)]');
  const { accessToken, refreshToken, user } = useAuthStore();
  const [step, setStep] = useState<'start' | 'verify' | 'done'>('start');
  const [sentTo, setSentTo] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = window.setTimeout(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => window.clearTimeout(id);
  }, [cooldown]);

  function reset() {
    setStep('start');
    setOtp('');
    setNewPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setError(null);
  }

  async function requestCode() {
    if (!accessToken) return;
    setBusy(true);
    setError(null);
    try {
      const res = await apiFetch<{ sentTo: string }>('/api/v1/auth/change-password/request', {
        method: 'POST',
        token: accessToken,
      });
      setSentTo(res.sentTo);
      setStep('verify');
      setCooldown(30);
    } catch (err) {
      setError(errorText(err, isFr));
    } finally {
      setBusy(false);
    }
  }

  async function confirm(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    if (newPassword.length < 8) {
      setError(isFr ? 'Le mot de passe doit contenir au moins 8 caractères.' : 'Password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError(isFr ? 'Les mots de passe ne correspondent pas.' : 'Passwords do not match.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await apiFetch('/api/v1/auth/change-password/confirm', {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ otp, newPassword, confirmPassword, refreshToken: refreshToken ?? undefined }),
      });
      markPasswordChanged();
      setStep('done');
      setOtp('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setError(errorText(err, isFr));
    } finally {
      setBusy(false);
    }
  }

  const pwMeets = newPassword.length >= 8;
  const pwMatch = confirmPassword.length > 0 && newPassword === confirmPassword;

  return (
    <div
      id={embedded ? undefined : 'driver-change-password'}
      className={embedded ? 'space-y-4' : 'rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm space-y-4 scroll-mt-4'}
    >
      {!embedded && (
      <button
        type="button"
        onClick={() => {
          if (open) reset();
          onOpenChange(!open);
        }}
        className="w-full flex items-center justify-between gap-3 text-left cursor-pointer"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <KeyRound className="h-4 w-4 text-[#2563EB] shrink-0" />
          <span className="min-w-0">
            <span className="block text-sm font-bold text-zinc-900">{isFr ? 'Changer le mot de passe' : 'Change password'}</span>
            <span className="block text-[11px] text-zinc-500">
              {isFr ? 'Vérification par code envoyé à votre courriel' : 'Verified with a code sent to your email'}
            </span>
          </span>
        </span>
        {user?.mustChangePassword ? (
          <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
            {isFr ? 'Recommandé' : 'Recommended'}
          </span>
        ) : (
          <span className="shrink-0 text-xs font-semibold text-[#2563EB]">{open ? (isFr ? 'Fermer' : 'Close') : isFr ? 'Ouvrir' : 'Open'}</span>
        )}
      </button>
      )}

      {(open || embedded) && (
        <div className={embedded ? 'space-y-4 max-w-md' : 'space-y-4 border-t border-zinc-100 pt-4'}>
          {step === 'start' && (
            <>
              <p className={helpCls}>
                {isFr
                  ? `Nous enverrons un code de vérification à 6 chiffres à ${user?.email ?? 'votre courriel'}. Entrez-le ensuite avec votre nouveau mot de passe.`
                  : `We’ll send a 6-digit verification code to ${user?.email ?? 'your email'}. Then enter it together with your new password.`}
              </p>
              {error && <InlineError text={error} />}
              <button type="button" disabled={busy} onClick={() => void requestCode()} className={primaryBtn}>
                {busy ? (isFr ? 'Envoi…' : 'Sending…') : isFr ? 'Envoyer le code' : 'Send verification code'}
              </button>
            </>
          )}

          {step === 'verify' && (
            <form onSubmit={confirm} className="space-y-3.5">
              <p className={helpCls}>
                {isFr ? `Code envoyé à ${sentTo}. Il expire dans 10 minutes.` : `Code sent to ${sentTo}. It expires in 10 minutes.`}
              </p>
              <label className="block space-y-1.5">
                <span className={labelCls}>{isFr ? 'Code de vérification' : 'Verification code'}</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={otp}
                  onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className={`${inputCls} font-mono tracking-[0.4em] text-center text-base`}
                />
              </label>
              <label className="block space-y-1.5">
                <span className={labelCls}>{isFr ? 'Nouveau mot de passe' : 'New password'}</span>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="new-password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={`${inputCls} pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? (isFr ? 'Masquer' : 'Hide password') : isFr ? 'Afficher' : 'Show password'}
                    className="absolute inset-y-0 right-0 px-3 flex items-center text-zinc-400 hover:text-zinc-700 cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </label>
              <label className="block space-y-1.5">
                <span className={labelCls}>{isFr ? 'Confirmer le mot de passe' : 'Confirm new password'}</span>
                <input
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  minLength={8}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={inputCls}
                />
              </label>
              <ul className="space-y-1 text-[11px]">
                <li className={pwMeets ? 'text-emerald-700' : 'text-zinc-500'}>{pwMeets ? '✓' : '•'} {isFr ? 'Au moins 8 caractères' : 'At least 8 characters'}</li>
                <li className={pwMatch ? 'text-emerald-700' : 'text-zinc-500'}>{pwMatch ? '✓' : '•'} {isFr ? 'Les mots de passe correspondent' : 'Passwords match'}</li>
              </ul>
              {error && <InlineError text={error} />}
              <button type="submit" disabled={busy || otp.length !== 6 || !pwMeets || !pwMatch} className={primaryBtn}>
                {busy ? (isFr ? 'Mise à jour…' : 'Updating…') : isFr ? 'Mettre à jour le mot de passe' : 'Update password'}
              </button>
              <button
                type="button"
                disabled={cooldown > 0 || busy}
                onClick={() => void requestCode()}
                className="w-full text-xs font-semibold text-[#2563EB] disabled:text-zinc-400 cursor-pointer disabled:cursor-not-allowed"
              >
                {cooldown > 0
                  ? isFr ? `Renvoyer le code dans ${cooldown}s` : `Resend code in ${cooldown}s`
                  : isFr ? 'Renvoyer le code' : 'Resend code'}
              </button>
            </form>
          )}

          {step === 'done' && (
            <div className="space-y-3">
              <div role="status" className="flex items-start gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {isFr
                    ? 'Mot de passe mis à jour. Vos autres appareils ont été déconnectés.'
                    : 'Password updated. You have been signed out on your other devices.'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  reset();
                  onOpenChange(false);
                }}
                className="w-full py-2.5 rounded-2xl border border-zinc-200 text-xs font-bold text-zinc-700 cursor-pointer"
              >
                {isFr ? 'Terminé' : 'Done'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** Shown once per app session after sign-in while the password is still the admin-issued one. */
export function ChangePasswordPrompt({
  isFr,
  onChangeNow,
  onLater,
}: {
  isFr: boolean;
  onChangeNow: () => void;
  onLater: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-3" role="dialog" aria-modal="true" aria-labelledby="pw-prompt-title">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 shadow-xl space-y-4">
        <div className="flex items-start gap-3">
          <ShieldAlert className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <h2 id="pw-prompt-title" className="text-base font-bold text-zinc-900">
              {isFr ? 'Changez votre mot de passe' : 'Change your password'}
            </h2>
            <p className="text-xs text-zinc-600 leading-relaxed">
              {isFr
                ? 'Vous utilisez le mot de passe temporaire créé par votre administrateur. Pour votre sécurité, remplacez-le par votre propre mot de passe :'
                : 'You are signed in with the temporary password your administrator created. For your security, replace it with your own password:'}
            </p>
          </div>
        </div>
        <ol className="space-y-2 text-xs text-zinc-700">
          {changePasswordSteps(isFr).map((text, i) => (
            <li key={text} className="flex gap-2.5">
              <span className="h-5 w-5 shrink-0 rounded-full bg-[#2563EB]/10 text-[#2563EB] text-[11px] font-bold flex items-center justify-center">{i + 1}</span>
              <span className="pt-0.5">{text}</span>
            </li>
          ))}
        </ol>
        <div className="grid grid-cols-2 gap-2 pt-1">
          <button type="button" onClick={onLater} className="py-3 rounded-2xl border border-zinc-200 text-xs font-bold text-zinc-700 cursor-pointer">
            {isFr ? 'Plus tard' : 'Remind me later'}
          </button>
          <button type="button" onClick={onChangeNow} className="py-3 rounded-2xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold cursor-pointer">
            {isFr ? 'Changer maintenant' : 'Change now'}
          </button>
        </div>
      </div>
    </div>
  );
}

function InlineError({ text }: { text: string }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
      <span>{text}</span>
    </div>
  );
}
