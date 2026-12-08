/**
 * Profile page for every signed-in role (office, supervisor, report viewer, platform admin, client):
 * account details, password reset with an emailed 6-digit code, install, language, sign out.
 * Drivers have the same password card in their own app's Profile tab.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Building2, Camera, CheckCircle2, Globe, KeyRound, Loader2, LogOut, Mail, Moon, ShieldAlert, ShieldCheck, Smartphone, Sun, Trash2, UserRound } from 'lucide-react';
import { useInstallFlow } from '../components/ui/InstallMobileApp.tsx';
import { AVATAR_ACCEPT, useMyAvatar } from '../hooks/useMyAvatar.ts';
import { MyAvatar } from '../components/ui/UserAvatar.tsx';
import { useAuthStore } from '../stores/authStore.ts';
import { signOut } from '../components/ui/LoadingDots.tsx';
import { ChangePasswordCard } from '../components/driver/ChangePassword.tsx';
import { InstallMobileAppCard } from '../components/ui/InstallMobileApp.tsx';

const ROLE_LABELS: Record<string, [string, string]> = {
  super_admin: ['Super administrateur', 'Super admin'],
  admin: ['Administrateur', 'Administrator'],
  dispatcher: ['Répartiteur', 'Dispatcher'],
  supervisor: ['Superviseur flotte et entretien', 'Fleet & maintenance supervisor'],
  driver: ['Chauffeur', 'Driver'],
  client: ['Client', 'Client'],
  report_viewer: ['Lecture des rapports', 'Report viewer'],
};

export function ProfilePage({ showInstall = true }: { showInstall?: boolean }) {
  const { user, locale, setLocale, accessToken } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [pwOpen, setPwOpen] = useState(true);
  const company = user?.activeCompany?.tradingName || user?.activeCompany?.legalName || '';
  const roleKey = user?.isPlatformAdmin && !user?.activeCompany ? 'super_admin' : (user?.role ?? '');
  const roleLabel = ROLE_LABELS[roleKey];
  const isDesktop = useIsDesktop();

  const { url: avatarUrl, upload, remove } = useMyAvatar();
  const fileRef = useRef<HTMLInputElement>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [photoMsg, setPhotoMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function uploadPhoto(file: File) {
    setPhotoBusy(true);
    setPhotoMsg(null);
    try {
      await upload(file);
      setPhotoMsg({ ok: true, text: isFr ? 'Photo de profil mise à jour.' : 'Profile photo updated.' });
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      const text =
        code === 'FILE_TOO_LARGE'
          ? isFr ? 'Image trop lourde (max 5 Mo).' : 'Image is too large (max 5 MB).'
          : code === 'UNSUPPORTED_IMAGE'
            ? isFr ? 'Format non pris en charge. Utilisez JPG, PNG ou WEBP.' : 'Unsupported format. Use JPG, PNG or WEBP.'
            : isFr ? 'Impossible de téléverser la photo. Réessayez.' : 'Could not upload the photo. Please try again.';
      setPhotoMsg({ ok: false, text });
    } finally {
      setPhotoBusy(false);
    }
  }

  async function removePhoto() {
    setPhotoBusy(true);
    setPhotoMsg(null);
    try {
      await remove();
      setPhotoMsg({ ok: true, text: isFr ? 'Photo retirée.' : 'Photo removed.' });
    } catch {
      setPhotoMsg({ ok: false, text: isFr ? 'Impossible de retirer la photo.' : 'Could not remove the photo.' });
    } finally {
      setPhotoBusy(false);
    }
  }

  if (isDesktop) {
    return (
      <DesktopProfile
        isFr={isFr}
        roleLabel={roleLabel ? (isFr ? roleLabel[0] : roleLabel[1]) : ''}
        company={company}
        hasPhoto={Boolean(avatarUrl)}
        photoBusy={photoBusy}
        photoMsg={photoMsg}
        onPickPhoto={(f) => void uploadPhoto(f)}
        onRemovePhoto={() => void removePhoto()}
        showInstall={showInstall}
      />
    );
  }

  return (
    <div className="max-w-md mx-auto space-y-3">
      <div className="rounded-3xl bg-white border border-zinc-200 p-4 dark:bg-[var(--surface)] dark:border-[var(--border)]">
        <div className="text-[11px] font-semibold uppercase tracking-wide text-zinc-500">{isFr ? 'Profil' : 'Profile'}</div>
        <div className="mt-3 flex items-center gap-4">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={photoBusy}
            aria-label={isFr ? 'Changer la photo de profil' : 'Change profile photo'}
            className="relative group rounded-full cursor-pointer disabled:cursor-wait"
          >
            <MyAvatar className="h-20 w-20 text-xl" fallbackClassName="bg-[#0F172A] text-white" />
            <span className="absolute bottom-0 right-0 h-7 w-7 rounded-full bg-[#2563EB] text-white border-2 border-white flex items-center justify-center shadow group-hover:bg-[#1D4ED8]">
              {photoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
            </span>
          </button>
          <div className="min-w-0">
            <div className="text-lg font-extrabold text-zinc-900 dark:text-[var(--text)] truncate">{user?.displayName}</div>
            <div className="text-xs text-zinc-500 break-all">{user?.email}</div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs font-semibold">
              <button type="button" disabled={photoBusy} onClick={() => fileRef.current?.click()} className="text-[#2563EB] hover:underline cursor-pointer disabled:opacity-50">
                {avatarUrl ? (isFr ? 'Changer la photo' : 'Change photo') : isFr ? 'Ajouter une photo' : 'Upload photo'}
              </button>
              {avatarUrl && (
                <button type="button" disabled={photoBusy} onClick={() => void removePhoto()} className="text-red-600 hover:underline cursor-pointer disabled:opacity-50">
                  {isFr ? 'Retirer' : 'Remove'}
                </button>
              )}
            </div>
            <div className="text-[10px] text-zinc-400">JPG, PNG, WEBP · max 5 {isFr ? 'Mo' : 'MB'}</div>
          </div>
          <input
            ref={fileRef}
            type="file"
            accept={AVATAR_ACCEPT}
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0] ?? null;
              e.target.value = '';
              if (f) void uploadPhoto(f);
            }}
          />
        </div>
        {photoMsg && (
          <div role={photoMsg.ok ? 'status' : 'alert'} className={`mt-3 rounded-xl px-3 py-2 text-xs ${photoMsg.ok ? 'bg-emerald-50 text-emerald-800 border border-emerald-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
            {photoMsg.text}
          </div>
        )}
        <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
          {roleLabel && (
            <span className="rounded-full bg-violet-100 text-violet-800 px-2.5 py-1 font-semibold">{isFr ? roleLabel[0] : roleLabel[1]}</span>
          )}
          {company && <span className="rounded-full bg-zinc-100 text-zinc-700 px-2.5 py-1 font-semibold">{company}</span>}
        </div>
      </div>

      <ChangePasswordCard isFr={isFr} open={pwOpen} onOpenChange={setPwOpen} />

      {showInstall && <InstallMobileAppCard />}

      <div className="rounded-2xl bg-white border border-zinc-200 p-4 flex items-center justify-between gap-3 dark:bg-[var(--surface)] dark:border-[var(--border)]">
        <div>
          <div className="text-sm font-bold text-zinc-900 dark:text-[var(--text)]">{isFr ? 'Langue' : 'Language'}</div>
          <div className="text-[11px] text-zinc-500">{isFr ? 'Français (Canada)' : 'English (Canada)'}</div>
        </div>
        <div className="inline-flex rounded-xl border border-zinc-200 p-0.5 text-xs font-semibold">
          {(['en-CA', 'fr-CA'] as const).map((l) => (
            <button key={l} type="button" onClick={() => setLocale(l)} className={`px-3 py-1.5 rounded-lg cursor-pointer ${locale === l ? 'bg-[#0F172A] text-white' : 'text-zinc-600'}`}>
              {l === 'en-CA' ? 'EN' : 'FR'}
            </button>
          ))}
        </div>
      </div>

      <button
        type="button"
        onClick={() => void signOut(accessToken)}
        className="w-full py-3 px-4 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
      >
        <LogOut className="h-4 w-4" /> {isFr ? 'Déconnexion' : 'Sign out'}
      </button>
    </div>
  );
}

/** Same breakpoint as the office sidebar layout (Tailwind `lg`). */
function useIsDesktop(): boolean {
  const query = '(min-width: 1024px)';
  const [desktop, setDesktop] = useState(() => typeof window !== 'undefined' && window.matchMedia(query).matches);
  useEffect(() => {
    const mq = window.matchMedia(query);
    const on = () => setDesktop(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return desktop;
}

const panel = 'rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm';

function Section({ icon, title, description, children, aside }: { icon: ReactNode; title: string; description: string; children: ReactNode; aside?: ReactNode }) {
  return (
    <section className={panel}>
      <header className="flex items-start justify-between gap-4 px-6 py-4 border-b border-[var(--border)]">
        <div className="flex items-start gap-3">
          <span className="h-9 w-9 rounded-xl bg-[#2563EB]/10 text-[#2563EB] flex items-center justify-center shrink-0">{icon}</span>
          <div>
            <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">{description}</p>
          </div>
        </div>
        {aside}
      </header>
      <div className="px-6 py-5">{children}</div>
    </section>
  );
}

function DetailRow({ icon, label, value }: { icon: ReactNode; label: string; value: ReactNode }) {
  return (
    <div className="flex items-start gap-3 py-2.5">
      <span className="mt-0.5 text-[var(--text-muted)] shrink-0">{icon}</span>
      <div className="min-w-0">
        <div className="text-[11px] font-medium uppercase tracking-wide text-[var(--text-muted)]">{label}</div>
        <div className="text-sm text-[var(--text)] break-words">{value}</div>
      </div>
    </div>
  );
}

function DesktopProfile({
  isFr,
  roleLabel,
  company,
  hasPhoto,
  photoBusy,
  photoMsg,
  onPickPhoto,
  onRemovePhoto,
  showInstall,
}: {
  isFr: boolean;
  roleLabel: string;
  company: string;
  hasPhoto: boolean;
  photoBusy: boolean;
  photoMsg: { ok: boolean; text: string } | null;
  onPickPhoto: (file: File) => void;
  onRemovePhoto: () => void;
  showInstall: boolean;
}) {
  const { user, locale, setLocale, accessToken, dark, toggleDark } = useAuthStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const install = useInstallFlow();
  const segBtn = (active: boolean) =>
    `px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
      active ? 'bg-[var(--surface)] text-[var(--text)] shadow-sm' : 'text-[var(--text-muted)] hover:text-[var(--text)]'
    }`;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-[var(--text)]">{isFr ? 'Mon profil' : 'My profile'}</h1>
        <p className="text-sm text-[var(--text-muted)] mt-1">
          {isFr ? 'Gérez vos informations, la sécurité de votre compte et vos préférences.' : 'Manage your personal details, account security and preferences.'}
        </p>
      </div>

      <div className="grid grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
        {/* Identity */}
        <aside className={`${panel} overflow-hidden`}>
          <div className="h-24 bg-gradient-to-br from-[#0F172A] via-[#13213f] to-[#1E3A8A]" />
          <div className="px-6 pb-6 -mt-12 flex flex-col items-center text-center">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={photoBusy}
              aria-label={isFr ? 'Changer la photo de profil' : 'Change profile photo'}
              className="relative group rounded-full ring-4 ring-[var(--surface)] cursor-pointer disabled:cursor-wait"
            >
              <MyAvatar className="h-24 w-24 text-2xl" fallbackClassName="bg-[#2563EB] text-white" />
              <span className="absolute inset-0 rounded-full bg-black/45 text-white text-[11px] font-semibold flex flex-col items-center justify-center gap-1 opacity-0 group-hover:opacity-100 transition">
                {photoBusy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                {isFr ? 'Changer' : 'Change'}
              </span>
            </button>
            <input
              ref={fileRef}
              type="file"
              accept={AVATAR_ACCEPT}
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.target.value = '';
                if (f) onPickPhoto(f);
              }}
            />
            <div className="mt-3 text-lg font-bold text-[var(--text)] leading-tight">{user?.displayName}</div>
            <div className="text-xs text-[var(--text-muted)] break-all">{user?.email}</div>
            {roleLabel && (
              <span className="mt-2.5 rounded-full bg-[#2563EB]/10 text-[#2563EB] px-3 py-1 text-[11px] font-semibold">{roleLabel}</span>
            )}

            <div className="mt-4 flex w-full gap-2">
              <button
                type="button"
                disabled={photoBusy}
                onClick={() => fileRef.current?.click()}
                className="flex-1 h-9 rounded-lg bg-[#0F172A] dark:bg-[#2563EB] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:opacity-90 cursor-pointer disabled:opacity-50"
              >
                {photoBusy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                {hasPhoto ? (isFr ? 'Changer la photo' : 'Change photo') : isFr ? 'Ajouter une photo' : 'Upload photo'}
              </button>
              {hasPhoto && (
                <button
                  type="button"
                  disabled={photoBusy}
                  onClick={onRemovePhoto}
                  title={isFr ? 'Retirer la photo' : 'Remove photo'}
                  className="h-9 w-9 rounded-lg border border-[var(--border)] text-[var(--text-muted)] hover:text-red-600 hover:border-red-200 flex items-center justify-center cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </div>
            <div className="mt-1.5 text-[11px] text-[var(--text-muted)]">JPG, PNG, WEBP · max 5 {isFr ? 'Mo' : 'MB'}</div>
            {photoMsg && (
              <div
                role={photoMsg.ok ? 'status' : 'alert'}
                className={`mt-3 w-full rounded-lg px-3 py-2 text-xs text-left ${
                  photoMsg.ok
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-300 dark:border-emerald-900/50'
                    : 'bg-red-50 text-red-700 border border-red-200 dark:bg-red-950/30 dark:text-red-300 dark:border-red-900/50'
                }`}
              >
                {photoMsg.text}
              </div>
            )}
          </div>
          <div className="px-6 py-3 border-t border-[var(--border)] divide-y divide-[var(--border)]">
            <DetailRow icon={<UserRound className="h-4 w-4" />} label={isFr ? 'Nom' : 'Name'} value={user?.displayName ?? '—'} />
            <DetailRow icon={<Mail className="h-4 w-4" />} label={isFr ? 'Courriel' : 'Email'} value={user?.email ?? '—'} />
            {company && <DetailRow icon={<Building2 className="h-4 w-4" />} label={isFr ? 'Entreprise' : 'Company'} value={company} />}
          </div>
        </aside>

        {/* Settings */}
        <div className="space-y-6 min-w-0">
          <Section
            icon={<KeyRound className="h-4 w-4" />}
            title={isFr ? 'Mot de passe' : 'Password'}
            description={isFr ? 'Changez votre mot de passe avec un code à 6 chiffres envoyé à votre courriel.' : 'Change your password with a 6-digit code sent to your email.'}
            aside={
              user?.mustChangePassword ? (
                <span className="shrink-0 rounded-full bg-amber-100 text-amber-800 px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1">
                  <ShieldAlert className="h-3.5 w-3.5" /> {isFr ? 'Mot de passe temporaire' : 'Temporary password'}
                </span>
              ) : (
                <span className="shrink-0 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300 px-2.5 py-1 text-[11px] font-semibold flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" /> {isFr ? 'Vérifié par courriel' : 'Email verified'}
                </span>
              )
            }
          >
            <ChangePasswordCard isFr={isFr} open onOpenChange={() => undefined} embedded />
          </Section>

          <Section
            icon={<Globe className="h-4 w-4" />}
            title={isFr ? 'Préférences' : 'Preferences'}
            description={isFr ? 'Langue et apparence de l’application sur cet appareil.' : 'Language and appearance of the app on this device.'}
          >
            <div className="divide-y divide-[var(--border)]">
              <div className="flex items-center justify-between gap-4 pb-4">
                <div>
                  <div className="text-sm font-medium text-[var(--text)]">{isFr ? 'Langue' : 'Language'}</div>
                  <div className="text-xs text-[var(--text-muted)]">{isFr ? 'Français (Canada)' : 'English (Canada)'}</div>
                </div>
                <div className="inline-flex rounded-xl bg-[var(--bg)] border border-[var(--border)] p-1">
                  <button type="button" onClick={() => setLocale('en-CA')} className={segBtn(locale === 'en-CA')}>English</button>
                  <button type="button" onClick={() => setLocale('fr-CA')} className={segBtn(locale === 'fr-CA')}>Français</button>
                </div>
              </div>
              <div className="flex items-center justify-between gap-4 pt-4">
                <div>
                  <div className="text-sm font-medium text-[var(--text)]">{isFr ? 'Apparence' : 'Appearance'}</div>
                  <div className="text-xs text-[var(--text-muted)]">{dark ? (isFr ? 'Mode sombre' : 'Dark mode') : isFr ? 'Mode clair' : 'Light mode'}</div>
                </div>
                <div className="inline-flex rounded-xl bg-[var(--bg)] border border-[var(--border)] p-1">
                  <button type="button" onClick={() => dark && toggleDark()} className={segBtn(!dark)}>
                    <Sun className="h-3.5 w-3.5" /> {isFr ? 'Clair' : 'Light'}
                  </button>
                  <button type="button" onClick={() => !dark && toggleDark()} className={segBtn(dark)}>
                    <Moon className="h-3.5 w-3.5" /> {isFr ? 'Sombre' : 'Dark'}
                  </button>
                </div>
              </div>
            </div>
          </Section>

          {showInstall && (
            <Section
              icon={<Smartphone className="h-4 w-4" />}
              title={isFr ? 'Application mobile' : 'Mobile app'}
              description={isFr ? `Installez ${install.appName} sur votre téléphone pour un accès rapide.` : `Install ${install.appName} on your phone for quick access.`}
            >
              {install.installed ? (
                <p className="text-sm text-emerald-600 flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4" /> {isFr ? 'L’app est installée sur cet appareil.' : 'The app is installed on this device.'}
                </p>
              ) : (
                <button
                  type="button"
                  onClick={install.open}
                  className="h-9 px-4 rounded-lg border border-[var(--border)] text-sm font-medium text-[var(--text)] hover:bg-[var(--bg)] flex items-center gap-2 cursor-pointer"
                >
                  <Smartphone className="h-4 w-4" /> {isFr ? 'Installer l’app' : 'Install the app'}
                </button>
              )}
              {install.sheet}
            </Section>
          )}

          <section className={`${panel} px-6 py-4 flex items-center justify-between gap-4`}>
            <div>
              <div className="text-sm font-semibold text-[var(--text)]">{isFr ? 'Session' : 'Session'}</div>
              <div className="text-xs text-[var(--text-muted)]">{isFr ? 'Déconnectez-vous de cet appareil.' : 'Sign out of DP FleetCore on this device.'}</div>
            </div>
            <button
              type="button"
              onClick={() => void signOut(accessToken)}
              className="h-9 px-4 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 dark:border-red-900/50 dark:hover:bg-red-950/30 text-sm font-semibold flex items-center gap-2 cursor-pointer"
            >
              <LogOut className="h-4 w-4" /> {isFr ? 'Déconnexion' : 'Sign out'}
            </button>
          </section>
        </div>
      </div>
    </div>
  );
}
