import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, FileText, Loader2, Paperclip, Pencil, Plus, Trash2, X, Zap } from 'lucide-react';
import { API_BASE, ApiClientError, apiFetch } from '../../services/api/client.ts';
import { appConfirm } from '../../components/ui/AppDialog';
import { fieldInput, fieldSelect } from '../../components/ui/WorkspacePrimitives.tsx';
import { optimizeUpload } from '../../utils/optimizeUpload.ts';

/**
 * Papers kept on a truck or a driver profile: several files, each with a type and a name.
 * - New truck/driver: files are queued (`pending`, can be renamed/retyped) and uploaded right after the record is saved.
 * - Existing truck/driver: lists its documents; add, rename, change type, open and delete.
 * Photos are shrunk in the browser before upload (PDFs untouched; if shrinking can't help, the original is sent).
 */

export type DocumentOwner = 'truck' | 'driver';

export const DOCUMENT_TYPES: Record<DocumentOwner, ReadonlyArray<{ value: string; en: string; fr: string }>> = {
  truck: [
    { value: 'TRUCK_REGISTRATION', en: 'Registration (immatriculation)', fr: 'Immatriculation' },
    { value: 'TRUCK_INSURANCE', en: 'Insurance', fr: 'Assurance' },
    { value: 'TRUCK_INSPECTION', en: 'Inspection (SAAQ / annual)', fr: 'Inspection (SAAQ / annuelle)' },
    { value: 'TRUCK_PERMIT', en: 'Permit', fr: 'Permis' },
    { value: 'TRUCK_OTHER', en: 'Other', fr: 'Autre' },
  ],
  driver: [
    { value: 'DRIVER_LICENCE', en: 'Driver’s licence', fr: 'Permis de conduire' },
    { value: 'DRIVER_MEDICAL', en: 'Medical certificate', fr: 'Certificat médical' },
    { value: 'DRIVER_ID', en: 'ID / work permit', fr: 'Pièce d’identité / permis de travail' },
    { value: 'DRIVER_CONTRACT', en: 'Contract / hiring papers', fr: 'Contrat / embauche' },
    { value: 'DRIVER_TRAINING', en: 'Training certificate', fr: 'Attestation de formation' },
    { value: 'DRIVER_RECORD', en: 'Driving record (SAAQ)', fr: 'Dossier de conduite (SAAQ)' },
    { value: 'DRIVER_OTHER', en: 'Other', fr: 'Autre' },
  ],
};

export interface PendingDocument {
  key: string;
  documentType: string;
  file: File;
  /** Name to save the file under (without extension); empty = the file's own name. */
  name?: string;
}

interface DocumentItem {
  id: string;
  documentType: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_BYTES = 20 * 1024 * 1024;
/** Files uploaded at the same time — fast, without flooding a slow connection. */
const PARALLEL_UPLOADS = 3;

export function documentLabel(owner: DocumentOwner, type: string, isFr: boolean): string {
  const t = DOCUMENT_TYPES[owner].find((x) => x.value === type);
  return t ? (isFr ? t.fr : t.en) : type;
}

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

const extOf = (name: string) => /\.[^./\\]{1,10}$/.exec(name)?.[0] ?? '';
const baseOf = (name: string) => name.replace(/\.[^./\\]{1,10}$/, '');

export interface UploadResult { originalBytes: number; uploadedBytes: number }

/**
 * Upload one file and attach it to a truck or driver. The photo is shrunk first; the network
 * request is retried once so a brief connection drop doesn't lose the file.
 */
export async function uploadEntityDocument(
  token: string, owner: DocumentOwner, ownerId: string, documentType: string, file: File, name?: string,
): Promise<UploadResult> {
  const optimized = await optimizeUpload(file);
  const wanted = name?.trim();
  const finalName = wanted ? `${baseOf(wanted) || wanted}${extOf(optimized.name)}` : optimized.name;
  const toSend = finalName === optimized.name ? optimized : new File([optimized], finalName, { type: optimized.type, lastModified: optimized.lastModified });
  const send = async () => {
    const fd = new FormData();
    fd.append('file', toSend);
    fd.append('documentType', documentType);
    fd.append(owner === 'truck' ? 'truckId' : 'driverId', ownerId);
    return fetch(`${API_BASE}/api/v1/documents`, { method: 'POST', credentials: 'include', headers: { Authorization: `Bearer ${token}` }, body: fd });
  };
  let res: Response;
  try {
    res = await send();
    if (res.status >= 500) res = await send();
  } catch {
    res = await send(); // network blip → one retry
  }
  if (!res.ok) throw new Error(`${file.name}: upload failed (${res.status})`);
  return { originalBytes: file.size, uploadedBytes: toSend.size };
}

/** Upload many files, a few at a time; returns the names that failed and the bytes saved. */
export async function uploadEntityDocuments(
  token: string, owner: DocumentOwner, ownerId: string,
  items: Array<{ documentType: string; file: File; name?: string; key?: string }>,
  onDone?: (key: string | undefined, ok: boolean) => void,
): Promise<{ failed: string[]; originalBytes: number; uploadedBytes: number }> {
  const failed: string[] = [];
  let originalBytes = 0;
  let uploadedBytes = 0;
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]!;
      try {
        const r = await uploadEntityDocument(token, owner, ownerId, item.documentType, item.file, item.name);
        originalBytes += r.originalBytes;
        uploadedBytes += r.uploadedBytes;
        onDone?.(item.key, true);
      } catch {
        failed.push(item.file.name);
        onDone?.(item.key, false);
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(PARALLEL_UPLOADS, items.length) }, worker));
  return { failed, originalBytes, uploadedBytes };
}

function validateFile(file: File, isFr: boolean): string | null {
  if (!ACCEPT.split(',').includes(file.type)) return isFr ? `${file.name} : PDF ou image seulement.` : `${file.name}: PDF or image only.`;
  if (file.size > MAX_BYTES) return isFr ? `${file.name} : 20 Mo maximum.` : `${file.name}: 20 MB maximum.`;
  return null;
}

export function EntityDocuments({
  owner,
  token,
  ownerId,
  isFr,
  pending,
  onPendingChange,
  onUploaded,
  className = '',
}: {
  owner: DocumentOwner;
  token: string;
  ownerId: string | null;
  isFr: boolean;
  pending: PendingDocument[];
  onPendingChange: (next: PendingDocument[]) => void;
  onUploaded?: () => void;
  className?: string;
}) {
  const types = DOCUMENT_TYPES[owner];
  const [docType, setDocType] = useState<string>(types[0]!.value);
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const [inputKey, setInputKey] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  /** The saved document being edited inline (type + name). */
  const [editing, setEditing] = useState<{ id: string; documentType: string; name: string } | null>(null);

  const noun = owner === 'truck'
    ? { title: isFr ? 'Documents du camion' : 'Truck documents', none: isFr ? 'Aucun document pour ce camion.' : 'No documents for this truck yet.', save: isFr ? 'l’enregistrement du véhicule' : 'you save the vehicle' }
    : { title: isFr ? 'Documents du chauffeur' : 'Driver documents', none: isFr ? 'Aucun document pour ce chauffeur.' : 'No documents for this driver yet.', save: isFr ? 'l’enregistrement du chauffeur' : 'you save the driver' };

  async function loadDocs() {
    if (!ownerId) { setDocs([]); return; }
    setLoading(true);
    try {
      const param = owner === 'truck' ? 'truckId' : 'driverId';
      const r = await apiFetch<{ items: DocumentItem[] }>(`/api/v1/documents?${param}=${encodeURIComponent(ownerId)}`, { token });
      const prefix = owner === 'truck' ? 'TRUCK_' : 'DRIVER_';
      setDocs(owner === 'driver' ? r.items.filter((d) => d.documentType.startsWith(prefix)) : r.items);
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void loadDocs(); setEditing(null); setSaved(''); setError(''); }, [ownerId, token, owner]);

  const permissionError = (action: 'edit' | 'delete') => owner === 'truck'
    ? (action === 'edit'
      ? (isFr ? 'Vous n’avez pas la permission de modifier les documents du camion.' : 'You don’t have permission to edit truck documents.')
      : (isFr ? 'Vous n’avez pas la permission de supprimer les documents du camion.' : 'You don’t have permission to delete truck documents.'))
    : (action === 'edit'
      ? (isFr ? 'Vous n’avez pas la permission de modifier les documents du chauffeur.' : 'You don’t have permission to edit driver documents.')
      : (isFr ? 'Vous n’avez pas la permission de supprimer les documents du chauffeur.' : 'You don’t have permission to delete driver documents.'));

  /** Update: change a document's type or name (the file itself is unchanged). */
  async function saveEdit() {
    if (!editing || !editing.name.trim()) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/v1/documents/${editing.id}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({ documentType: editing.documentType, name: editing.name.trim() }),
      });
      setEditing(null);
      await loadDocs();
      onUploaded?.();
    } catch (e) {
      setError(e instanceof ApiClientError && e.status === 403 ? permissionError('edit') : isFr ? 'Échec de la modification.' : 'Could not save the change.');
    } finally {
      setBusy(false);
    }
  }

  /** Delete: removes the record and the stored file, after confirmation. */
  async function deleteDoc(d: DocumentItem) {
    const ok = await appConfirm({
      title: isFr ? 'Supprimer ce document ?' : 'Delete this document?',
      message: isFr
        ? `« ${d.originalName} » (${documentLabel(owner, d.documentType, true)}) sera supprimé définitivement.`
        : `"${d.originalName}" (${documentLabel(owner, d.documentType, false)}) will be permanently deleted.`,
      confirmLabel: isFr ? 'Supprimer' : 'Delete',
      cancelLabel: isFr ? 'Annuler' : 'Cancel',
      tone: 'danger',
    });
    if (!ok) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch(`/api/v1/documents/${d.id}`, { method: 'DELETE', token });
      if (editing?.id === d.id) setEditing(null);
      await loadDocs();
      onUploaded?.();
    } catch (e) {
      setError(e instanceof ApiClientError && e.status === 403 ? permissionError('delete') : isFr ? 'Échec de la suppression.' : 'Could not delete the document.');
    } finally {
      setBusy(false);
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    setSaved('');
    const list = Array.from(files);
    const invalid = list.map((f) => validateFile(f, isFr)).find(Boolean);
    if (invalid) { setError(invalid); setInputKey((k) => k + 1); return; }
    if (!ownerId) {
      onPendingChange([...pending, ...list.map((file) => ({ key: `${Date.now()}-${file.name}-${Math.random()}`, documentType: docType, file, name: baseOf(file.name) }))]);
      setInputKey((k) => k + 1);
      return;
    }
    setBusy(true);
    setUploading({ done: 0, total: list.length });
    try {
      // Upload every file (3 at a time); one failure doesn't stop the others.
      const result = await uploadEntityDocuments(token, owner, ownerId, list.map((file) => ({ documentType: docType, file })),
        () => setUploading((u) => (u ? { ...u, done: u.done + 1 } : u)));
      await loadDocs();
      onUploaded?.();
      if (result.failed.length) {
        setError(isFr ? `Non envoyés : ${result.failed.join(', ')}` : `Not uploaded: ${result.failed.join(', ')}`);
      }
      if (result.uploadedBytes < result.originalBytes * 0.9) {
        setSaved(isFr
          ? `Fichiers optimisés : ${formatBytes(result.originalBytes)} → ${formatBytes(result.uploadedBytes)}`
          : `Files optimized: ${formatBytes(result.originalBytes)} → ${formatBytes(result.uploadedBytes)}`);
      }
    } finally {
      setBusy(false);
      setUploading(null);
      setInputKey((k) => k + 1);
    }
  }

  async function openDoc(id: string) {
    // Open the tab right away (avoids pop-up blockers), then load the file into it.
    const win = window.open('', '_blank');
    const res = await fetch(`${API_BASE}/api/v1/documents/${id}/file`, { credentials: 'include', headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { win?.close(); setError(isFr ? 'Impossible d’ouvrir le document.' : 'Could not open the document.'); return; }
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location.href = url; else window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const count = ownerId ? docs.length : pending.length;
  return (
    <div
      className={`rounded-xl border-2 border-dashed p-3 space-y-2.5 transition-colors ${dragOver ? 'border-[var(--primary,#2563eb)] bg-blue-50/60 dark:bg-blue-950/20' : 'border-[var(--border)]'} ${className}`}
      onDragOver={(e) => { e.preventDefault(); if (!busy) setDragOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!busy) void onFiles(e.dataTransfer.files); }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <Paperclip className="h-3.5 w-3.5" />
          {noun.title}
          {count > 0 && <span className="rounded-full bg-[var(--bg)] px-2 py-0.5 text-[10px] font-bold">{count}</span>}
          <span className="font-normal text-[var(--text-muted)]">
            {isFr ? '— plusieurs fichiers permis (PDF ou image, 20 Mo max chacun)' : '— several files allowed (PDF or image, 20 MB max each)'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <select value={docType} onChange={(e) => setDocType(e.target.value)} className={`${fieldSelect} !w-auto`} aria-label={isFr ? 'Type de document' : 'Document type'}>
            {types.map((t) => <option key={t.value} value={t.value}>{isFr ? t.fr : t.en}</option>)}
          </select>
          <label className={`inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs font-medium cursor-pointer hover:bg-[var(--bg)] ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {uploading ? `${uploading.done}/${uploading.total}` : isFr ? 'Ajouter des fichiers' : 'Add files'}
            <input key={inputKey} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => void onFiles(e.target.files)} />
          </label>
        </div>
      </div>
      <p className="text-[11px] text-[var(--text-muted)] flex items-start gap-1">
        <Zap className="h-3 w-3 mt-0.5 shrink-0 text-amber-500" />
        <span>
          {isFr
            ? 'Sélectionnez ou glissez-déposez plusieurs fichiers. Les photos sont réduites automatiquement avant l’envoi (lisibles, beaucoup plus légères) ; les PDF restent intacts.'
            : 'Select or drag & drop several files. Photos are shrunk automatically before upload (still sharp, much lighter); PDFs stay as they are.'}
        </span>
      </p>

      {uploading && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg)]" role="progressbar" aria-valuemin={0} aria-valuemax={uploading.total} aria-valuenow={uploading.done}>
          <div className="h-full rounded-full bg-[var(--primary,#2563eb)] transition-all duration-300" style={{ width: `${Math.max(8, (uploading.done / uploading.total) * 100)}%` }} />
        </div>
      )}
      {error && <p className="text-xs text-red-600">{error}</p>}
      {saved && <p className="text-xs text-emerald-700 dark:text-emerald-400 flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5" />{saved}</p>}

      {!ownerId && pending.length > 0 && (
        <ul className="space-y-1 text-xs">
          {pending.map((p) => (
            <li key={p.key} className="flex flex-wrap items-center gap-2 rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              {/* Each queued file can be renamed and keeps its own type. */}
              <input
                value={p.name ?? baseOf(p.file.name)}
                onChange={(e) => onPendingChange(pending.map((x) => (x.key === p.key ? { ...x, name: e.target.value } : x)))}
                maxLength={200}
                className={`${fieldInput} !py-1 min-w-[10rem] flex-1`}
                aria-label={isFr ? `Nom de ${p.file.name}` : `Name of ${p.file.name}`}
                title={p.file.name}
              />
              <span className="shrink-0 text-[10px] text-[var(--text-muted)]">{extOf(p.file.name)} · {formatBytes(p.file.size)}</span>
              <select
                value={p.documentType}
                onChange={(e) => onPendingChange(pending.map((x) => (x.key === p.key ? { ...x, documentType: e.target.value } : x)))}
                className={`${fieldSelect} !w-auto !py-1 text-xs`}
                aria-label={isFr ? `Type de ${p.file.name}` : `Type of ${p.file.name}`}
              >
                {types.map((t) => <option key={t.value} value={t.value}>{isFr ? t.fr : t.en}</option>)}
              </select>
              <button type="button" onClick={() => onPendingChange(pending.filter((x) => x.key !== p.key))} className="p-1 text-[var(--text-muted)] hover:text-red-600 cursor-pointer" aria-label={isFr ? `Retirer ${p.file.name}` : `Remove ${p.file.name}`}>
                <X className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
          <li className="text-[11px] text-[var(--text-muted)]">
            {isFr
              ? `${pending.length} fichier(s) seront envoyés à ${noun.save}.`
              : `${pending.length} file(s) will be uploaded when ${noun.save}.`}
          </li>
        </ul>
      )}

      {ownerId && (
        loading ? (
          <p className="text-xs text-[var(--text-muted)] flex items-center gap-1.5"><Loader2 className="h-3.5 w-3.5 animate-spin" />{isFr ? 'Chargement…' : 'Loading…'}</p>
        ) : docs.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">{noun.none}</p>
        ) : (
          <ul className="space-y-1 text-xs">
            {docs.map((d) => (
              editing?.id === d.id ? (
                <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg border border-[var(--primary,#2563eb)]/40 bg-[var(--bg)] px-2.5 py-2">
                  <select
                    value={editing.documentType}
                    onChange={(e) => setEditing({ ...editing, documentType: e.target.value })}
                    className={`${fieldSelect} !w-auto`}
                    aria-label={isFr ? 'Type de document' : 'Document type'}
                  >
                    {types.map((t) => <option key={t.value} value={t.value}>{isFr ? t.fr : t.en}</option>)}
                  </select>
                  <input
                    autoFocus
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); void saveEdit(); } if (e.key === 'Escape') setEditing(null); }}
                    maxLength={200}
                    className={`${fieldInput} min-w-[12rem] flex-1`}
                    aria-label={isFr ? 'Nom du document' : 'Document name'}
                  />
                  <div className="flex gap-1.5">
                    <button type="button" onClick={() => setEditing(null)} className="rounded-lg border border-[var(--border)] px-2.5 py-1.5 font-semibold hover:bg-[var(--surface)] cursor-pointer">
                      {isFr ? 'Annuler' : 'Cancel'}
                    </button>
                    <button type="button" onClick={() => void saveEdit()} disabled={busy || !editing.name.trim()} className="rounded-lg bg-[var(--primary,#2563eb)] px-2.5 py-1.5 font-semibold text-white disabled:opacity-50 cursor-pointer">
                      {isFr ? 'Enregistrer' : 'Save'}
                    </button>
                  </div>
                </li>
              ) : (
                <li key={d.id} className="flex items-center justify-between gap-2 rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
                  <span className="flex min-w-0 items-center gap-1.5">
                    <FileText className="h-3.5 w-3.5 shrink-0" />
                    <span className="font-semibold shrink-0">{documentLabel(owner, d.documentType, isFr)}</span>
                    <span className="truncate text-[var(--text-muted)]" title={d.originalName}>{d.originalName}</span>
                    <span className="shrink-0 text-[var(--text-muted)]">· {formatBytes(d.sizeBytes)} · {d.uploadedAt.slice(0, 10)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button type="button" onClick={() => void openDoc(d.id)} title={isFr ? 'Ouvrir' : 'Open'} className="inline-flex items-center gap-1 rounded p-1 text-[var(--primary)] hover:underline cursor-pointer">
                      <ExternalLink className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{isFr ? 'Ouvrir' : 'Open'}</span>
                    </button>
                    {d.documentType.startsWith(owner === 'truck' ? 'TRUCK_' : 'DRIVER_') && (<>
                    <button
                      type="button"
                      onClick={() => setEditing({ id: d.id, documentType: d.documentType, name: baseOf(d.originalName) })}
                      title={isFr ? 'Renommer / modifier' : 'Rename / edit'}
                      aria-label={isFr ? `Modifier ${d.originalName}` : `Edit ${d.originalName}`}
                      className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--text)] cursor-pointer"
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void deleteDoc(d)}
                      disabled={busy}
                      title={isFr ? 'Supprimer' : 'Delete'}
                      aria-label={isFr ? `Supprimer ${d.originalName}` : `Delete ${d.originalName}`}
                      className="rounded p-1 text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 cursor-pointer disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                    </>)}
                  </span>
                </li>
              )
            ))}
          </ul>
        )
      )}
    </div>
  );
}
