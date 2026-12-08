/**
 * Profile page for every signed-in role (office, supervisor, report viewer, platform admin, client):
 * account details, password reset with an emailed 6-digit code, install, language, sign out.
 * Drivers have the same password card in their own app's Profile tab.
 */
import { useRef, useState } from 'react';
import { Camera, Loader2, LogOut } from 'lucide-react';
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

  return (
    <div className="max-w-md mx-auto space-y-3">
      <h1 className="hidden lg:block text-xl font-bold tracking-tight">{isFr ? 'Mon profil' : 'My profile'}</h1>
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
