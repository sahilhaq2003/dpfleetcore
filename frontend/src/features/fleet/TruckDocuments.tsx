import { useEffect, useState } from 'react';
import { ExternalLink, FileText, Loader2, Paperclip, Pencil, Plus, Trash2, X } from 'lucide-react';
import { API_BASE, ApiClientError, apiFetch } from '../../services/api/client.ts';
import { appConfirm } from '../../components/ui/AppDialog';
import { fieldInput, fieldSelect } from '../../components/ui/WorkspacePrimitives.tsx';
import { optimizeUpload } from '../../utils/optimizeUpload.ts';

/** Papers kept per truck (FMJ keeps "#02 - L891487 - IMMATRICULATION 2026.pdf", "… INSURANCE 2026.pdf"). */
export const TRUCK_DOCUMENT_TYPES = [
  { value: 'TRUCK_REGISTRATION', en: 'Registration (immatriculation)', fr: 'Immatriculation' },
  { value: 'TRUCK_INSURANCE', en: 'Insurance', fr: 'Assurance' },
  { value: 'TRUCK_INSPECTION', en: 'Inspection (SAAQ / annual)', fr: 'Inspection (SAAQ / annuelle)' },
  { value: 'TRUCK_PERMIT', en: 'Permit', fr: 'Permis' },
  { value: 'TRUCK_OTHER', en: 'Other', fr: 'Autre' },
] as const;

export interface PendingTruckDocument {
  key: string;
  documentType: string;
  file: File;
}

interface TruckDocumentItem {
  id: string;
  documentType: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  uploadedAt: string;
}

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX_BYTES = 20 * 1024 * 1024;

export function truckDocumentLabel(type: string, isFr: boolean): string {
  const t = TRUCK_DOCUMENT_TYPES.find((x) => x.value === type);
  return t ? (isFr ? t.fr : t.en) : type;
}

/** Upload one file and attach it to a truck. */
export async function uploadTruckDocument(token: string, truckId: string, documentType: string, file: File): Promise<void> {
  const fd = new FormData();
  fd.append('file', await optimizeUpload(file));
  fd.append('documentType', documentType);
  fd.append('truckId', truckId);
  const res = await fetch(`${API_BASE}/api/v1/documents`, {
    method: 'POST',
    credentials: 'include',
    headers: { Authorization: `Bearer ${token}` },
    body: fd,
  });
  if (!res.ok) throw new Error(`${file.name}: upload failed (${res.status})`);
}

function validateFile(file: File, isFr: boolean): string | null {
  if (!ACCEPT.split(',').includes(file.type)) return isFr ? `${file.name} : PDF ou image seulement.` : `${file.name}: PDF or image only.`;
  if (file.size > MAX_BYTES) return isFr ? `${file.name} : 20 Mo maximum.` : `${file.name}: 20 MB maximum.`;
  return null;
}

/**
 * Documents section of the truck form.
 * - New truck: files are queued (`pending`) and uploaded by the page right after the truck is saved.
 * - Existing truck: lists its documents and uploads new ones immediately.
 */
export function TruckDocuments({
  token,
  truckId,
  isFr,
  pending,
  onPendingChange,
  onUploaded,
}: {
  token: string;
  truckId: string | null;
  isFr: boolean;
  pending: PendingTruckDocument[];
  onPendingChange: (next: PendingTruckDocument[]) => void;
  onUploaded?: () => void;
}) {
  const [docType, setDocType] = useState<string>(TRUCK_DOCUMENT_TYPES[0].value);
  const [docs, setDocs] = useState<TruckDocumentItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [inputKey, setInputKey] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  /** The saved document being edited inline (type + name). */
  const [editing, setEditing] = useState<{ id: string; documentType: string; name: string } | null>(null);

  async function loadDocs() {
    if (!truckId) { setDocs([]); return; }
    setLoading(true);
    try {
      const r = await apiFetch<{ items: TruckDocumentItem[] }>(`/api/v1/documents?truckId=${encodeURIComponent(truckId)}`, { token });
      setDocs(r.items);
    } catch {
      setDocs([]);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => { void loadDocs(); setEditing(null); }, [truckId, token]);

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
      setError(e instanceof ApiClientError && e.status === 403
        ? (isFr ? 'Vous n’avez pas la permission de modifier les documents du camion.' : 'You don’t have permission to edit truck documents.')
        : isFr ? 'Échec de la modification.' : 'Could not save the change.');
    } finally {
      setBusy(false);
    }
  }

  /** Delete: removes the record and the stored file, after confirmation. */
  async function deleteDoc(d: TruckDocumentItem) {
    const ok = await appConfirm({
      title: isFr ? 'Supprimer ce document ?' : 'Delete this document?',
      message: isFr
        ? `« ${d.originalName} » (${truckDocumentLabel(d.documentType, true)}) sera supprimé définitivement.`
        : `"${d.originalName}" (${truckDocumentLabel(d.documentType, false)}) will be permanently deleted.`,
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
      setError(e instanceof ApiClientError && e.status === 403
        ? (isFr ? 'Vous n’avez pas la permission de supprimer les documents du camion.' : 'You don’t have permission to delete truck documents.')
        : isFr ? 'Échec de la suppression.' : 'Could not delete the document.');
    } finally {
      setBusy(false);
    }
  }

  async function onFiles(files: FileList | null) {
    if (!files?.length) return;
    setError('');
    const list = Array.from(files);
    const invalid = list.map((f) => validateFile(f, isFr)).find(Boolean);
    if (invalid) { setError(invalid); setInputKey((k) => k + 1); return; }
    if (!truckId) {
      onPendingChange([...pending, ...list.map((file) => ({ key: `${Date.now()}-${file.name}-${Math.random()}`, documentType: docType, file }))]);
      setInputKey((k) => k + 1);
      return;
    }
    setBusy(true);
    try {
      // Upload every file; one failure doesn't stop the others.
      const failed: string[] = [];
      for (const file of list) {
        try { await uploadTruckDocument(token, truckId, docType, file); } catch { failed.push(file.name); }
      }
      await loadDocs();
      onUploaded?.();
      if (failed.length) {
        setError(isFr ? `Non envoyés : ${failed.join(', ')}` : `Not uploaded: ${failed.join(', ')}`);
      }
    } finally {
      setBusy(false);
      setInputKey((k) => k + 1);
    }
  }

  async function openDoc(id: string) {
    const res = await fetch(`${API_BASE}/api/v1/documents/${id}/file`, { credentials: 'include', headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) { setError(isFr ? 'Impossible d’ouvrir le document.' : 'Could not open the document.'); return; }
    const url = URL.createObjectURL(await res.blob());
    window.open(url, '_blank', 'noopener');
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const count = truckId ? docs.length : pending.length;
  return (
    <div
      className={`sm:col-span-3 lg:col-span-6 rounded-xl border-2 border-dashed p-3 space-y-2.5 transition-colors ${dragOver ? 'border-[var(--primary,#2563eb)] bg-blue-50/60 dark:bg-blue-950/20' : 'border-[var(--border)]'}`}
      onDragOver={(e) => { e.preventDefault(); if (!busy) setDragOver(true); }}
      onDragLeave={(e) => { if (e.currentTarget === e.target) setDragOver(false); }}
      onDrop={(e) => { e.preventDefault(); setDragOver(false); if (!busy) void onFiles(e.dataTransfer.files); }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
          <Paperclip className="h-3.5 w-3.5" />
          {isFr ? 'Documents du camion' : 'Truck documents'}
          {count > 0 && (
            <span className="rounded-full bg-[var(--bg)] px-2 py-0.5 text-[10px] font-bold">{count}</span>
          )}
          <span className="font-normal text-[var(--text-muted)]">
            {isFr ? '— plusieurs fichiers permis (PDF ou image, 20 Mo max chacun)' : '— several files allowed (PDF or image, 20 MB max each)'}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <select value={docType} onChange={(e) => setDocType(e.target.value)} className={`${fieldSelect} !w-auto`} aria-label={isFr ? 'Type de document' : 'Document type'}>
            {TRUCK_DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{isFr ? t.fr : t.en}</option>)}
          </select>
          <label className={`inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-2.5 py-2 text-xs font-medium cursor-pointer hover:bg-[var(--bg)] ${busy ? 'opacity-60 pointer-events-none' : ''}`}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Plus className="h-3.5 w-3.5" />}
            {isFr ? 'Ajouter des fichiers' : 'Add files'}
            <input key={inputKey} type="file" accept={ACCEPT} multiple className="sr-only" onChange={(e) => void onFiles(e.target.files)} />
          </label>
        </div>
      </div>
      <p className="text-[11px] text-[var(--text-muted)]">
        {isFr
          ? 'Sélectionnez ou glissez-déposez plusieurs fichiers à la fois. Le type choisi s’applique aux nouveaux fichiers ; vous pouvez le changer pour chacun.'
          : 'Select or drag & drop several files at once. The chosen type applies to the new files; you can change it for each one.'}
      </p>

      {error && <p className="text-xs text-red-600">{error}</p>}

      {!truckId && pending.length > 0 && (
        <ul className="space-y-1 text-xs">
          {pending.map((p) => (
            <li key={p.key} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg)] px-2.5 py-1.5">
              <span className="flex min-w-0 flex-1 items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate text-[var(--text-muted)]" title={p.file.name}>{p.file.name}</span>
              </span>
              <span className="flex items-center gap-1">
                {/* Each queued file keeps its own type. */}
                <select
                  value={p.documentType}
                  onChange={(e) => onPendingChange(pending.map((x) => (x.key === p.key ? { ...x, documentType: e.target.value } : x)))}
                  className={`${fieldSelect} !w-auto !py-1 text-xs`}
                  aria-label={isFr ? `Type de ${p.file.name}` : `Type of ${p.file.name}`}
                >
                  {TRUCK_DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{isFr ? t.fr : t.en}</option>)}
                </select>
                <button type="button" onClick={() => onPendingChange(pending.filter((x) => x.key !== p.key))} className="p-1 text-[var(--text-muted)] hover:text-red-600 cursor-pointer" aria-label={isFr ? `Retirer ${p.file.name}` : `Remove ${p.file.name}`}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            </li>
          ))}
          <li className="text-[11px] text-[var(--text-muted)]">
            {isFr
              ? `${pending.length} fichier(s) seront envoyés à l’enregistrement du véhicule.`
              : `${pending.length} file(s) will be uploaded when you save the vehicle.`}
          </li>
        </ul>
      )}

      {truckId && (
        loading ? (
          <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Chargement…' : 'Loading…'}</p>
        ) : docs.length === 0 ? (
          <p className="text-xs text-[var(--text-muted)]">{isFr ? 'Aucun document pour ce camion.' : 'No documents for this truck yet.'}</p>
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
                    {TRUCK_DOCUMENT_TYPES.map((t) => <option key={t.value} value={t.value}>{isFr ? t.fr : t.en}</option>)}
                  </select>
                  <input
                    value={editing.name}
                    onChange={(e) => setEditing({ ...editing, name: e.target.value })}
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
                    <span className="font-semibold shrink-0">{truckDocumentLabel(d.documentType, isFr)}</span>
                    <span className="truncate text-[var(--text-muted)]" title={d.originalName}>{d.originalName}</span>
                    <span className="shrink-0 text-[var(--text-muted)]">· {d.uploadedAt.slice(0, 10)}</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button type="button" onClick={() => void openDoc(d.id)} title={isFr ? 'Ouvrir' : 'Open'} className="inline-flex items-center gap-1 rounded p-1 text-[var(--primary)] hover:underline cursor-pointer">
                      <ExternalLink className="h-3.5 w-3.5" /> <span className="hidden sm:inline">{isFr ? 'Ouvrir' : 'Open'}</span>
                    </button>
                    {d.documentType.startsWith('TRUCK_') && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditing({ id: d.id, documentType: d.documentType, name: d.originalName.replace(/\.[^.]{1,10}$/, '') })}
                          title={isFr ? 'Modifier' : 'Edit'}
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
                      </>
                    )}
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
