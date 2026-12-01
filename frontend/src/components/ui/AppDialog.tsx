import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, HelpCircle, Trash2 } from 'lucide-react';
import { fieldInput, secondaryBtn } from './WorkspacePrimitives';

/**
 * In-app replacement for window.confirm / window.prompt:
 * a centered, themed dialog that returns a Promise.
 *   if (!(await appConfirm({ title, message, tone: 'danger' }))) return;
 *   const reason = await appPrompt({ title, input: { label, required: true } }); // null = cancelled
 */
export type DialogTone = 'danger' | 'warning' | 'primary' | 'success';

export interface DialogOptions {
  title: string;
  message?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: DialogTone;
  input?: { label?: string; placeholder?: string; required?: boolean; multiline?: boolean; defaultValue?: string; minLength?: number };
}

interface DialogRequest extends DialogOptions {
  id: number;
  resolve: (value: string | null) => void;
}

let current: DialogRequest | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());

function openDialog(options: DialogOptions): Promise<string | null> {
  return new Promise((resolve) => {
    current?.resolve(null);
    current = { ...options, id: nextId++, resolve };
    emit();
  });
}

function closeDialog(value: string | null) {
  const request = current;
  current = null;
  emit();
  request?.resolve(value);
}

export async function appConfirm(options: Omit<DialogOptions, 'input'>): Promise<boolean> {
  return (await openDialog(options)) !== null;
}

export function appPrompt(options: DialogOptions & { input: NonNullable<DialogOptions['input']> }): Promise<string | null> {
  return openDialog(options);
}

const TONES: Record<DialogTone, { icon: typeof Trash2; iconBox: string; button: string }> = {
  danger: { icon: Trash2, iconBox: 'bg-red-100 text-red-600 dark:bg-red-950/60 dark:text-red-400', button: 'bg-red-600 hover:bg-red-700' },
  warning: { icon: AlertTriangle, iconBox: 'bg-amber-100 text-amber-600 dark:bg-amber-950/60 dark:text-amber-400', button: 'bg-amber-600 hover:bg-amber-700' },
  primary: { icon: HelpCircle, iconBox: 'bg-blue-100 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400', button: 'bg-[#2563EB] hover:bg-[#1D4ED8]' },
  success: { icon: CheckCircle2, iconBox: 'bg-emerald-100 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-400', button: 'bg-emerald-600 hover:bg-emerald-700' },
};

/** Mount once near the app root. */
export function AppDialogHost() {
  const dialog = useSyncExternalStore(
    (listener) => { listeners.add(listener); return () => listeners.delete(listener); },
    () => current,
    () => null,
  );
  const [value, setValue] = useState('');
  const [touched, setTouched] = useState(false);
  const inputRef = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!dialog) return;
    setValue(dialog.input?.defaultValue ?? '');
    setTouched(false);
    const focusTimer = window.setTimeout(() => (dialog.input ? inputRef.current : confirmRef.current)?.focus(), 30);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeDialog(null); };
    window.addEventListener('keydown', onKey);
    return () => { window.clearTimeout(focusTimer); window.removeEventListener('keydown', onKey); };
  }, [dialog?.id]);

  const tone = TONES[dialog?.tone ?? 'primary'];
  const Icon = tone.icon;
  const minLength = dialog?.input?.required ? Math.max(1, dialog.input.minLength ?? 1) : 0;
  const invalid = Boolean(dialog?.input) && value.trim().length < minLength;
  const submit = () => {
    if (!dialog) return;
    if (invalid) { setTouched(true); inputRef.current?.focus(); return; }
    closeDialog(dialog.input ? value.trim() : 'ok');
  };

  return (
    <AnimatePresence>
      {dialog && (
        <motion.div
          key={dialog.id}
          className="fixed inset-0 z-[100] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={() => closeDialog(null)}
          role="presentation"
        >
          <motion.div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby={`app-dialog-title-${dialog.id}`}
            className="w-full max-w-md rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl overflow-hidden"
            initial={{ opacity: 0, scale: 0.95, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: 0.16 }}
            onClick={(e) => e.stopPropagation()}
          >
            <form onSubmit={(e) => { e.preventDefault(); submit(); }}>
              <div className="p-5 flex items-start gap-3.5">
                <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${tone.iconBox}`}>
                  <Icon className="h-5 w-5" />
                </div>
                <div className="min-w-0 flex-1 space-y-1">
                  <h3 id={`app-dialog-title-${dialog.id}`} className="text-sm font-bold text-[var(--text)]">{dialog.title}</h3>
                  {dialog.message && <p className="text-xs text-[var(--text-muted)] leading-relaxed whitespace-pre-line">{dialog.message}</p>}
                  {dialog.input && (
                    <div className="pt-2">
                      {dialog.input.label && <label className="block mb-1 text-[11px] font-semibold text-[var(--text-muted)]">{dialog.input.label}{dialog.input.required ? ' *' : ''}</label>}
                      {dialog.input.multiline ? (
                        <textarea ref={inputRef} rows={3} value={value} placeholder={dialog.input.placeholder} onChange={(e) => setValue(e.target.value)} className={`${fieldInput} resize-none`} />
                      ) : (
                        <input ref={inputRef} value={value} placeholder={dialog.input.placeholder} onChange={(e) => setValue(e.target.value)} className={fieldInput} />
                      )}
                      {touched && invalid && <p className="mt-1 text-[11px] text-red-600">{minLength > 1 ? `Please enter at least ${minLength} characters.` : 'This field is required.'}</p>}
                    </div>
                  )}
                </div>
              </div>
              <div className="px-5 py-3.5 bg-[var(--bg)]/60 border-t border-[var(--border)] flex justify-end gap-2">
                <button type="button" onClick={() => closeDialog(null)} className={secondaryBtn}>{dialog.cancelLabel ?? 'Cancel'}</button>
                <button
                  ref={confirmRef}
                  type="submit"
                  className={`inline-flex items-center justify-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold text-white shadow-xs cursor-pointer ${tone.button}`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{dialog.confirmLabel ?? 'OK'}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
