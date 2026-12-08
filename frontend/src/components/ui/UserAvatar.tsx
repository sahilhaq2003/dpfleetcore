import { useMyAvatar } from '../../hooks/useMyAvatar.ts';
import { useAuthStore } from '../../stores/authStore.ts';

/** The signed-in user's photo, or their initials when no photo is uploaded. */
export function MyAvatar({ className = 'h-8 w-8 text-xs', fallbackClassName = 'bg-[var(--primary)] text-white' }: { className?: string; fallbackClassName?: string }) {
  const { url } = useMyAvatar();
  const name = useAuthStore((s) => s.user?.displayName) ?? '?';
  const initials = name.split(/\s+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?';
  if (url) return <img src={url} alt="" className={`${className} rounded-full object-cover shrink-0`} />;
  return <span className={`${className} ${fallbackClassName} rounded-full font-semibold flex items-center justify-center shrink-0`}>{initials}</span>;
}
