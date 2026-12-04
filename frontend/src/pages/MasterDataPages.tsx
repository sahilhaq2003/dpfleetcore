import { useEffect, useState, type FormEvent } from 'react';
import { Wrench, CheckCircle2, AlertTriangle, Search, KeyRound, Pencil, Trash2, Truck, Route as RouteIcon } from 'lucide-react';
import { Link } from 'react-router';
import { apiFetch } from '../services/api/client.ts';
import { useAuthStore } from '../stores/authStore.ts';
import { StatusBadge } from '../components/ui/StatusBadge.tsx';
import { OWNERSHIP_BADGE_CLASS, OWNERSHIP_ROW_CLASS, ownershipTone } from '../features/fleet/fleetHelpers.ts';
import { useFleetPartners } from '../features/fleet/useFleetPartners.ts';
import { FleetPartnersManager } from '../features/fleet/FleetPartnersManager.tsx';
import { partnerKey } from '../shared/fleet/partners.ts';
import { TruckDocuments, type PendingTruckDocument } from '../features/fleet/TruckDocuments.tsx';
import { EntityDocuments, uploadEntityDocuments, type PendingDocument } from '../features/documents/EntityDocuments.tsx';
import { normalizeVin, vinIssues, vinModelYear } from '../shared/fleet/vin.ts';
import { ApiClientError } from '../services/api/client.ts';
import {
  CollapsibleFormPanel,
  ConfirmDeleteModal,
  DataLoadingCard,
  fieldInput,
  fieldLabel,
  fieldSelect,
  KpiStrip,
  PageHeader,
  primaryBtn,
  SearchFilterBar,
  SearchableSelect,
  secondaryBtn,
  PasswordInput,
} from '../components/ui/WorkspacePrimitives.tsx';

const TRUCK_MAKES = ['Kenworth', 'Peterbilt', 'Freightliner', 'Volvo', 'Mack', 'Western Star', 'International', 'Ford', 'Other'];
const LICENCE_CLASSES = [
  { value: '1', labelFr: 'Classe 1 (Lourd / Semi-remorque)', labelEn: 'Class 1 (Heavy / Semi)' },
  { value: '2', labelFr: 'Classe 2 (Autobus)', labelEn: 'Class 2 (Bus)' },
  { value: '3', labelFr: 'Classe 3 (Camion porteur)', labelEn: 'Class 3 (Straight Truck)' },
  { value: '5', labelFr: 'Classe 5 (Véhicule léger)', labelEn: 'Class 5 (Passenger)' },
];

export function TrucksPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  /** Track-on-map only for users with the live map (not fleet & maintenance supervisors). */
  const canTrack = useAuthStore((s) => Boolean(s.user?.abilities?.includes('live_map')));
  /** Company admins can add / rename / remove vehicle partners. */
  const canManagePartners = useAuthStore((s) => Boolean(s.user?.abilities?.includes('settings')));
  const [partnersOpen, setPartnersOpen] = useState(false);
  const [items, setItems] = useState<
    Array<{
      id: string;
      unitNumber: string;
      plate: string;
      make: string | null;
      model: string | null;
      year: number | null;
      assignedDriverId: string | null;
      cardHint: string | null;
      ownershipType: 'COMPANY' | 'PARTNER';
      businessPartnerName: string | null;
      vin: string | null;
      registrationExpiry: string | null;
      insuranceExpiry: string | null;
      documentCount?: number;
      status: string;
      equipmentType: { labelFr: string; labelEn: string };
    }>
  >([]);
  const [eqTypes, setEqTypes] = useState<Array<{ id: string; labelFr: string; labelEn: string }>>([]);
  const [drivers, setDrivers] = useState<Array<{ id: string; fullName: string }>>([]);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [initialLoading, setInitialLoading] = useState(true);
  const [formOpen, setFormOpen] = useState(false);
  const [editTruckId, setEditTruckId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<{ id: string; label: string } | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [unitNumber, setUnitNumber] = useState('');
  const [plate, setPlate] = useState('');
  const [equipmentTypeId, setEquipmentTypeId] = useState('');
  const [make, setMake] = useState('Kenworth');
  const [model, setModel] = useState('');
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [assignedDriverId, setAssignedDriverId] = useState('');
  const [cardHint, setCardHint] = useState('');
  const [ownershipType, setOwnershipType] = useState<'COMPANY' | 'PARTNER'>('COMPANY');
  const [businessPartnerName, setBusinessPartnerName] = useState('');
  const fleetPartners = useFleetPartners(accessToken);
  const [vin, setVin] = useState('');
  const [registrationExpiry, setRegistrationExpiry] = useState('');
  const [insuranceExpiry, setInsuranceExpiry] = useState('');
  const [pendingDocs, setPendingDocs] = useState<PendingTruckDocument[]>([]);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  async function load() {
    if (!accessToken) return;
    const [tr, cat, driverRes] = await Promise.all([
      apiFetch<{ items: typeof items }>(`/api/v1/trucks?q=${encodeURIComponent(q)}${statusFilter ? `&status=${statusFilter}` : ''}`, { token: accessToken }),
      apiFetch<{ equipmentTypes: typeof eqTypes }>('/api/v1/master-data/catalogues', { token: accessToken }),
      apiFetch<{ items: typeof drivers }>('/api/v1/drivers', { token: accessToken }),
    ]);
    setItems(tr.items);
    setEqTypes(cat.equipmentTypes);
    setDrivers(driverRes.items);
    if (!equipmentTypeId && cat.equipmentTypes[0]) setEquipmentTypeId(cat.equipmentTypes[0].id);
    setInitialLoading(false);
  }

  useEffect(() => { void load(); }, [accessToken, q, statusFilter]);

  function openNewTruck() {
    setEditTruckId(null);
    setUnitNumber('');
    setPlate('');
    setMake('Kenworth');
    setModel('');
    setYear(String(new Date().getFullYear()));
    setAssignedDriverId('');
    setCardHint('');
    setOwnershipType('COMPANY');
    setBusinessPartnerName('');
    setVin('');
    setRegistrationExpiry('');
    setInsuranceExpiry('');
    setPendingDocs([]);
    setFormError('');
    setFormOpen((v) => !v);
  }

  function openEditTruck(t: (typeof items)[number]) {
    setEditTruckId(t.id);
    setUnitNumber(t.unitNumber);
    setPlate(t.plate);
    const matchedEq = eqTypes.find((eq) => eq.labelEn === t.equipmentType.labelEn || eq.labelFr === t.equipmentType.labelFr);
    if (matchedEq) setEquipmentTypeId(matchedEq.id);
    setMake(t.make ?? 'Kenworth');
    setModel(t.model ?? '');
    setYear(t.year ? String(t.year) : '');
    setAssignedDriverId(t.assignedDriverId ?? '');
    setCardHint(t.cardHint ?? '');
    setOwnershipType(t.ownershipType ?? 'COMPANY');
    setBusinessPartnerName(t.businessPartnerName ?? '');
    setVin(t.vin ?? '');
    setRegistrationExpiry(t.registrationExpiry?.slice(0, 10) ?? '');
    setInsuranceExpiry(t.insuranceExpiry?.slice(0, 10) ?? '');
    setPendingDocs([]);
    setFormError('');
    setFormOpen(true);
  }

  async function createTruck(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || saving) return;
    setFormError('');
    const cleanVin = normalizeVin(vin);
    if (cleanVin && vinIssues(cleanVin).some((issue) => issue !== 'checkDigit')) {
      setFormError(isFr ? 'Le NIV (no de série) doit avoir 17 caractères, sans I, O ni Q.' : 'The VIN (serial number) must be 17 characters, without I, O or Q.');
      return;
    }
    const payload = {
      unitNumber,
      plate,
      equipmentTypeId,
      make: make || null,
      model: model || null,
      year: year ? Number(year) : null,
      assignedDriverId: assignedDriverId || null,
      cardHint: cardHint.trim() || null,
      // Ownership is only sent by companies with fleet partners (FMJ); others never touch it.
      ...(fleetPartners.enabled
        ? { ownershipType, businessPartnerName: ownershipType === 'PARTNER' ? businessPartnerName.trim() || null : null }
        : {}),
      vin: cleanVin || null,
      registrationExpiry: registrationExpiry || null,
      insuranceExpiry: insuranceExpiry || null,
    };
    setSaving(true);
    try {
      let truckId = editTruckId;
      if (editTruckId) {
        await apiFetch(`/api/v1/trucks/${editTruckId}`, { method: 'PATCH', token: accessToken, body: JSON.stringify(payload) });
      } else {
        const created = await apiFetch<{ id: string }>('/api/v1/trucks', { method: 'POST', token: accessToken, body: JSON.stringify(payload) });
        truckId = created.id;
      }
      // Documents chosen before the truck existed are attached now.
      const { failed } = pendingDocs.length
        ? await uploadEntityDocuments(accessToken, 'truck', truckId!, pendingDocs)
        : { failed: [] as string[] };
      setPendingDocs([]);
      if (failed.length) {
        setEditTruckId(truckId);
        setFormError(isFr ? `Véhicule enregistré, mais ces fichiers n’ont pas été envoyés : ${failed.join(', ')}` : `Vehicle saved, but these files did not upload: ${failed.join(', ')}`);
        await load();
        return;
      }
      setEditTruckId(null);
      setUnitNumber('');
      setPlate('');
      setModel('');
      setVin('');
      setFormOpen(false);
      await load();
    } catch (err) {
      if (err instanceof ApiClientError && err.code === 'TRUCK_DUPLICATE') {
        const field = (err.details as { field?: string; unitNumber?: string } | null)?.field;
        const other = (err.details as { unitNumber?: string } | null)?.unitNumber ?? '';
        const wasDeleted = Boolean((err.details as { deleted?: boolean } | null)?.deleted);
        const label = field === 'vin' ? (isFr ? 'Ce NIV' : 'This VIN') : field === 'plate' ? (isFr ? 'Cette plaque' : 'This plate') : (isFr ? 'Ce numéro d’unité' : 'This unit number');
        setFormError(isFr
          ? `${label} est déjà utilisé par le camion ${other}${wasDeleted ? ' (supprimé)' : ''}.`
          : `${label} is already used by truck ${other}${wasDeleted ? ' (deleted)' : ''}.`);
      } else {
        setFormError(err instanceof Error ? err.message : isFr ? 'Échec de l’enregistrement.' : 'Save failed.');
      }
    } finally {
      setSaving(false);
    }
  }

  async function confirmDeleteTruck() {
    if (!accessToken || !deleteTarget) return;
    setDeleting(true);
    try {
      await apiFetch(`/api/v1/trucks/${deleteTarget.id}`, { method: 'DELETE', token: accessToken });
      setDeleteTarget(null);
      await load();
    } finally {
      setDeleting(false);
    }
  }

  async function truckAction(id: string, action: 'enter-garage' | 'release' | 'out-of-service') {
    if (!accessToken) return;
    await apiFetch(`/api/v1/trucks/${id}/${action}`, { method: 'POST', token: accessToken, body: JSON.stringify({}) });
    await load();
  }

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={isFr ? 'Registre de flotte (Véhicules)' : 'Fleet Register (Vehicles)'}
        subtitle={isFr ? 'Gérez vos camions, catégories Québec et statuts de disponibilité.' : 'Manage your fleet units, Quebec vehicle categories, and availability.'}
        actionLabel={isFr ? 'Ajouter véhicule' : 'Add Vehicle'}
        formOpen={formOpen}
        onToggleForm={openNewTruck}
      />

      <KpiStrip
        items={[
          { label: isFr ? 'Total véhicules' : 'Total Vehicles', value: items.length },
          { label: isFr ? 'Disponibles' : 'Available', value: items.filter((t) => t.status === 'AVAILABLE').length },
          { label: isFr ? 'Assignés' : 'Assigned', value: items.filter((t) => t.status === 'ASSIGNED').length },
          { label: isFr ? 'Garage / Hors service' : 'Garage / OOS', value: items.filter((t) => t.status === 'IN_GARAGE' || t.status === 'OUT_OF_SERVICE').length },
        ]}
      />

      <CollapsibleFormPanel
        open={formOpen}
        focusKey={editTruckId}
        title={editTruckId ? (isFr ? `Modifier le véhicule ${unitNumber}` : `Edit Vehicle ${unitNumber}`) : isFr ? 'Enregistrer un nouveau véhicule' : 'Register New Vehicle'}
        subtitle={isFr ? 'Sélectionnez la catégorie et la marque dans les menus déroulants.' : 'Select vehicle category and make from the dropdowns.'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={createTruck} className="grid sm:grid-cols-3 lg:grid-cols-6 gap-3 items-end">
          <div>
            <label className={fieldLabel}>{isFr ? 'Unité *' : 'Unit # *'}</label>
            <input required value={unitNumber} onChange={(e) => setUnitNumber(e.target.value)} placeholder="T-103" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Plaque *' : 'Plate *'}</label>
            <input required value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="LE49230" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Catégorie *' : 'Category *'}</label>
            <select value={equipmentTypeId} onChange={(e) => setEquipmentTypeId(e.target.value)} className={fieldSelect}>
              {eqTypes.map((eq) => <option key={eq.id} value={eq.id}>{isFr ? eq.labelFr : eq.labelEn}</option>)}
            </select>
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Marque' : 'Make'}</label>
            <select value={make} onChange={(e) => setMake(e.target.value)} className={fieldSelect}>
              {TRUCK_MAKES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Modèle' : 'Model'}</label>
            <input value={model} onChange={(e) => setModel(e.target.value)} placeholder="T880" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Année' : 'Year'}</label>
            <input type="number" min={1985} max={2035} value={year} onChange={(e) => setYear(e.target.value)} className={fieldInput} />
          </div>
          {/* Ownership only for companies with fleet partners switched on (FMJ). */}
          {fleetPartners.enabled && (
            <div>
              <label className={fieldLabel}>{isFr ? 'Propriétaire' : 'Ownership'}</label>
              <select
                value={ownershipType === 'PARTNER' ? `partner:${businessPartnerName}` : 'COMPANY'}
                onChange={(e) => {
                  const value = e.target.value;
                  if (value === 'COMPANY') { setOwnershipType('COMPANY'); setBusinessPartnerName(''); }
                  else { setOwnershipType('PARTNER'); setBusinessPartnerName(value.slice('partner:'.length)); }
                }}
                className={fieldSelect}
              >
                <option value="COMPANY">{isFr ? 'Propriétaire (entreprise)' : 'Owner (company)'}</option>
                {fleetPartners.partners.map((p) => (
                  <option key={p.name} value={`partner:${p.name}`}>{isFr ? `Partenaire — ${p.name}` : `Partner — ${p.name}`}</option>
                ))}
                {/* A truck saved with a partner no longer in the list stays visible until changed. */}
                {ownershipType === 'PARTNER' && businessPartnerName && !fleetPartners.partners.some((p) => p.name === businessPartnerName) && (
                  <option value={`partner:${businessPartnerName}`}>{businessPartnerName}</option>
                )}
              </select>
            </div>
          )}
          <div>
            <label className={fieldLabel}>{isFr ? 'Chauffeur habituel' : 'Default driver'}</label>
            <SearchableSelect value={assignedDriverId} onChange={setAssignedDriverId} placeholder={`— ${isFr ? 'Aucun' : 'None'} —`} searchPlaceholder={isFr ? 'Rechercher…' : 'Search…'} emptyLabel={isFr ? 'Aucun résultat' : 'No matches found'}
              options={drivers.map((driver) => ({ value: driver.id, label: driver.fullName }))} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Carte carburant / SuperPass' : 'Fuel card / SuperPass'}</label>
            <input value={cardHint} onChange={(e) => setCardHint(e.target.value)} placeholder="PETRO #00164" className={fieldInput} />
          </div>
          <div className="sm:col-span-2">
            <label className={fieldLabel}>{isFr ? 'NIV / No de série (VIN)' : 'VIN / Serial number (No de série)'}</label>
            <input
              value={vin}
              onChange={(e) => setVin(normalizeVin(e.target.value).slice(0, 17))}
              placeholder="1NKZL40X6MJ972493"
              maxLength={20}
              spellCheck={false}
              autoCapitalize="characters"
              className={`${fieldInput} font-mono tracking-wide`}
              aria-describedby="vin-help"
            />
            {(() => {
              if (!vin) return <p id="vin-help" className="mt-1 text-[11px] text-[var(--text-muted)]">{isFr ? '17 caractères (sur l’immatriculation).' : '17 characters (on the registration).'}</p>;
              const issues = vinIssues(vin);
              const vinYear = issues.length === 0 ? vinModelYear(vin) : null;
              const yearMismatch = vinYear !== null && year && Number(year) !== vinYear;
              return (
                <p id="vin-help" className={`mt-1 text-[11px] ${issues.length ? 'text-amber-600' : yearMismatch ? 'text-amber-600' : 'text-emerald-600'}`}>
                  {issues.includes('length') || issues.includes('characters')
                    ? (isFr ? `${vin.length}/17 caractères — pas de I, O ni Q.` : `${vin.length}/17 characters — no I, O or Q.`)
                    : issues.includes('checkDigit')
                      ? (isFr ? 'Chiffre de contrôle invalide — vérifiez le NIV sur l’immatriculation.' : 'Check digit does not match — double-check the VIN on the registration.')
                      : yearMismatch
                        ? (isFr ? `NIV valide (modèle ${vinYear}), mais l’année saisie est ${year}.` : `Valid VIN (model year ${vinYear}), but the year entered is ${year}.`)
                        : (isFr ? `NIV valide · modèle ${vinYear}` : `Valid VIN · model year ${vinYear}`)}
                </p>
              );
            })()}
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Échéance immatriculation' : 'Registration expiry'}</label>
            <input type="date" value={registrationExpiry} onChange={(e) => setRegistrationExpiry(e.target.value)} className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Échéance assurance' : 'Insurance expiry'}</label>
            <input type="date" value={insuranceExpiry} onChange={(e) => setInsuranceExpiry(e.target.value)} className={fieldInput} />
          </div>
          {accessToken && (
            <TruckDocuments
              token={accessToken}
              truckId={editTruckId}
              isFr={isFr}
              pending={pendingDocs}
              onPendingChange={setPendingDocs}
              onUploaded={() => void load()}
            />
          )}
          {formError && <p className="sm:col-span-3 lg:col-span-6 text-xs text-red-600" role="alert">{formError}</p>}
          <div className="sm:col-span-3 lg:col-span-6 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{isFr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" disabled={saving} className={primaryBtn}>{saving ? (isFr ? 'Enregistrement…' : 'Saving…') : isFr ? 'Enregistrer véhicule' : 'Save Vehicle'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-2xs">
        <div className="p-3.5 border-b border-[var(--border)] flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="h-3.5 w-3.5 text-[var(--text-muted)] absolute left-3 top-2.5" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={isFr ? 'Rechercher unité, plaque, marque…' : 'Search unit, plate, make…'} className={`${fieldInput} pl-8`} />
          </div>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={`${fieldSelect} w-auto min-w-[160px] hidden lg:block`}>
            <option value="">{isFr ? 'Tous les statuts' : 'All statuses'}</option>
            <option value="AVAILABLE">AVAILABLE</option>
            <option value="ASSIGNED">ASSIGNED</option>
            <option value="IN_GARAGE">IN_GARAGE</option>
            <option value="OUT_OF_SERVICE">OUT_OF_SERVICE</option>
          </select>
          {/* Phones: status chips instead of the dropdown (desktop keeps the dropdown). */}
          <div className="lg:hidden -mx-1 w-[calc(100%+0.5rem)] flex gap-1.5 overflow-x-auto no-scrollbar px-1 pb-0.5">
            {[
              { v: '', en: 'All', fr: 'Tous', dot: 'bg-slate-400' },
              { v: 'AVAILABLE', en: 'Available', fr: 'Disponibles', dot: 'bg-emerald-500' },
              { v: 'ASSIGNED', en: 'On a job', fr: 'En mission', dot: 'bg-blue-500' },
              { v: 'IN_GARAGE', en: 'Garage', fr: 'Garage', dot: 'bg-amber-500' },
              { v: 'OUT_OF_SERVICE', en: 'Out of service', fr: 'Hors service', dot: 'bg-red-500' },
            ].map((c) => (
              <button key={c.v || 'all'} type="button" onClick={() => setStatusFilter(c.v)} aria-pressed={statusFilter === c.v}
                className={`shrink-0 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border cursor-pointer transition-colors ${
                  statusFilter === c.v ? 'bg-[#0F172A] text-white border-[#0F172A]' : 'bg-[var(--surface)] text-[var(--text-muted)] border-[var(--border)]'
                }`}>
                <span className={`h-1.5 w-1.5 rounded-full ${c.dot}`} />{isFr ? c.fr : c.en}
              </button>
            ))}
          </div>
        </div>
        {initialLoading ? (
          <div className="p-12 flex flex-col items-center justify-center gap-2.5 text-xs text-[var(--text-muted)]">
            <DataLoadingCard label={isFr ? 'Chargement des véhicules…' : 'Loading vehicles…'} />
          </div>
        ) : (
        <div>
          {fleetPartners.enabled && (
            <div className="flex flex-wrap items-center gap-3 px-3 pt-3 text-[11px] text-[var(--text-muted)]">
              <span className="font-semibold">{isFr ? 'Propriété :' : 'Ownership:'}</span>
              <span className={`inline-flex rounded-full border px-2 py-0.5 font-semibold ${OWNERSHIP_BADGE_CLASS.company}`}>{isFr ? 'Propriétaire' : 'Owner'}</span>
              {fleetPartners.partners.map((p) => (
                <span key={p.name} className={`inline-flex rounded-full border px-2 py-0.5 font-semibold ${OWNERSHIP_BADGE_CLASS[p.color]}`}>{p.name}</span>
              ))}
              {canManagePartners && (
                <button type="button" onClick={() => setPartnersOpen(true)}
                  className="ml-auto inline-flex items-center gap-1 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text)] hover:bg-[var(--bg)] cursor-pointer">
                  <Pencil className="h-3 w-3" /> {isFr ? 'Gérer les partenaires' : 'Manage partners'}
                </button>
              )}
            </div>
          )}
          {fleetPartners.enabled && (
            <FleetPartnersManager
              open={partnersOpen}
              onClose={() => setPartnersOpen(false)}
              setting={fleetPartners}
              truckCounts={items.reduce<Record<string, number>>((acc, t) => {
                if (t.ownershipType === 'PARTNER' && t.businessPartnerName) {
                  const k = partnerKey(t.businessPartnerName);
                  acc[k] = (acc[k] ?? 0) + 1;
                }
                return acc;
              }, {})}
            />
          )}
          {/* Phones & tablets: one card per truck with large touch actions (desktop keeps the table below). */}
          <div className="lg:hidden p-3 space-y-3 dp-stagger">
            {items.length === 0 && (
              <div className="py-10 text-center text-xs text-[var(--text-muted)]">
                <Truck className="h-7 w-7 mx-auto mb-2 opacity-40" />
                {isFr ? 'Aucun véhicule.' : 'No vehicles found.'}
              </div>
            )}
            {items.map((t) => {
              const tone = ownershipTone(t, fleetPartners);
              const driverName = t.assignedDriverId
                ? drivers.find((driver) => driver.id === t.assignedDriverId)?.fullName ?? (isFr ? 'Chauffeur inactif' : 'Inactive driver')
                : null;
              const today = new Date().toISOString().slice(0, 10);
              const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
              const expiryFlags = [
                { label: isFr ? 'Immat.' : 'Reg.', date: t.registrationExpiry?.slice(0, 10) },
                { label: isFr ? 'Assur.' : 'Ins.', date: t.insuranceExpiry?.slice(0, 10) },
              ].filter((x) => x.date && x.date <= soon);
              const vehicle = [t.year, t.make, t.model].filter(Boolean).join(' ');
              const actionBtn = 'h-10 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer active:scale-[0.98] transition';
              return (
                <article key={t.id} className={`rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-2xs overflow-hidden ${OWNERSHIP_ROW_CLASS[tone]}`}>
                  {/* Header */}
                  <div className="p-3.5 pb-2.5 flex items-start gap-3">
                    <span className="h-11 w-11 shrink-0 rounded-xl bg-[#0F172A] text-white flex items-center justify-center">
                      <Truck className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-base font-extrabold leading-tight">{t.unitNumber}</span>
                        <span className="rounded-md bg-[var(--bg)] border border-[var(--border)] px-1.5 py-0.5 font-mono text-[11px] font-semibold">{t.plate}</span>
                      </div>
                      <div className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                        {vehicle || '—'} · {isFr ? t.equipmentType.labelFr : t.equipmentType.labelEn}
                      </div>
                    </div>
                    <div className="shrink-0"><StatusBadge status={t.status} locale={locale} /></div>
                  </div>

                  {fleetPartners.enabled && (
                    <div className="px-3.5 -mt-1 pb-2">
                      <span className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold ${OWNERSHIP_BADGE_CLASS[tone]}`}>
                        {t.ownershipType === 'PARTNER' ? t.businessPartnerName || (isFr ? 'Partenaire' : 'Partner') : (isFr ? 'Propriétaire' : 'Owner')}
                      </span>
                    </div>
                  )}

                  {/* Details */}
                  <dl className="mx-3.5 mb-3 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--border)] text-xs">
                    <div className="bg-[var(--surface)] p-2.5 min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{isFr ? 'Chauffeur' : 'Driver'}</dt>
                      <dd className="mt-0.5 font-medium truncate">{driverName ?? '—'}</dd>
                    </div>
                    <div className="bg-[var(--surface)] p-2.5 min-w-0">
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{isFr ? 'Carte carburant' : 'Fuel card'}</dt>
                      <dd className="mt-0.5 font-mono text-[11px] truncate">{t.cardHint ?? '—'}</dd>
                    </div>
                    <div className="bg-[var(--surface)] p-2.5 min-w-0 col-span-2">
                      <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">{isFr ? 'NIV / no de série' : 'VIN'}</dt>
                      <dd className="mt-0.5 font-mono text-[11px] break-all">{t.vin ?? <span className="italic text-[var(--text-muted)]">{isFr ? 'NIV manquant' : 'No VIN'}</span>}</dd>
                    </div>
                    <div className="bg-[var(--surface)] p-2.5 min-w-0 col-span-2 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">Documents</dt>
                        <dd className="mt-0.5">
                          <button type="button" onClick={() => openEditTruck(t)} className="text-[var(--primary)] font-semibold cursor-pointer">
                            {t.documentCount ?? 0} {isFr ? 'fichier(s)' : 'file(s)'}
                          </button>
                        </dd>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {expiryFlags.map((x) => (
                          <span key={x.label} className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${x.date! < today ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                            {x.label} {x.date! < today ? (isFr ? 'expirée' : 'expired') : x.date}
                          </span>
                        ))}
                      </div>
                    </div>
                  </dl>

                  {/* Actions */}
                  <div className="px-3.5 pb-3.5 grid grid-cols-2 gap-2">
                    <button type="button" onClick={() => openEditTruck(t)} className={`${actionBtn} border-[var(--border)] bg-[var(--surface)]`}>
                      <Pencil className="h-3.5 w-3.5" /> {isFr ? 'Modifier' : 'Edit'}
                    </button>
                    {(t.status === 'IN_GARAGE' || t.status === 'OUT_OF_SERVICE') ? (
                      <button type="button" onClick={() => void truckAction(t.id, 'release')} className={`${actionBtn} border-emerald-600 bg-emerald-600 text-white`}>
                        <CheckCircle2 className="h-3.5 w-3.5" /> {isFr ? 'Libérer' : 'Release'}
                      </button>
                    ) : (
                      <button type="button" onClick={() => void truckAction(t.id, 'enter-garage')} className={`${actionBtn} border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-200`}>
                        <Wrench className="h-3.5 w-3.5" /> {isFr ? 'Au garage' : 'To garage'}
                      </button>
                    )}
                    {t.status !== 'OUT_OF_SERVICE' && (
                      <button type="button" onClick={() => void truckAction(t.id, 'out-of-service')} className={`${actionBtn} border-red-300 text-red-600 bg-[var(--surface)]`}>
                        <AlertTriangle className="h-3.5 w-3.5" /> {isFr ? 'Hors service' : 'Out of service'}
                      </button>
                    )}
                    {canTrack && (
                      <Link to={`../map?vehicle=${encodeURIComponent(t.id)}`} relative="path" className={`${actionBtn} border-blue-200 text-[#2563EB] bg-[var(--surface)]`}>
                        <RouteIcon className="h-3.5 w-3.5" /> {isFr ? 'Suivre' : 'Track'}
                      </Link>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget({ id: t.id, label: `${t.unitNumber} (${t.plate})` })}
                      className={`${actionBtn} border-red-200 text-red-600 bg-[var(--surface)] ${canTrack ? '' : 'col-span-2'}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" /> {isFr ? 'Supprimer' : 'Delete'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          {/* Fixed layout: columns share the page width and content wraps, so the table never scrolls sideways. */}
          <table className="hidden lg:table w-full table-fixed text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg)]/50 text-left text-[var(--text-muted)]">
                <th className="w-[19%] md:w-[15%] p-2.5 font-semibold">{isFr ? 'Camion' : 'Truck'}</th>
                <th className="w-[33%] md:w-[24%] p-2.5 font-semibold">{isFr ? 'Véhicule / NIV' : 'Vehicle / VIN'}</th>
                <th className="w-[26%] md:w-[19%] p-2.5 font-semibold">{isFr ? 'Chauffeur / carte' : 'Driver / fuel card'}</th>
                <th className="hidden md:table-cell md:w-[15%] p-2.5 font-semibold">{isFr ? 'Documents' : 'Documents'}</th>
                <th className="hidden lg:table-cell lg:w-[11%] p-2.5 font-semibold">{isFr ? 'Statut' : 'Status'}</th>
                <th className="w-[22%] md:w-[16%] p-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {items.map((t) => {
                const tone = ownershipTone(t, fleetPartners);
                const driverName = t.assignedDriverId
                  ? drivers.find((driver) => driver.id === t.assignedDriverId)?.fullName ?? (isFr ? 'Chauffeur inactif' : 'Inactive driver')
                  : null;
                const today = new Date().toISOString().slice(0, 10);
                const soon = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
                const expiryFlags = [
                  { label: isFr ? 'Immat.' : 'Reg.', date: t.registrationExpiry?.slice(0, 10) },
                  { label: isFr ? 'Assur.' : 'Ins.', date: t.insuranceExpiry?.slice(0, 10) },
                ].filter((x) => x.date && x.date <= soon);
                const documents = (
                  <div className="flex flex-wrap items-center gap-1">
                    <button type="button" onClick={() => openEditTruck(t)} className="text-[var(--primary)] hover:underline cursor-pointer" title={isFr ? 'Voir / ajouter des documents' : 'View / add documents'}>
                      {t.documentCount ?? 0} {isFr ? 'fichier(s)' : 'file(s)'}
                    </button>
                    {expiryFlags.map((x) => (
                      <span key={x.label} className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${x.date! < today ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-800'}`}>
                        {x.label} {x.date! < today ? (isFr ? 'expirée' : 'expired') : x.date}
                      </span>
                    ))}
                  </div>
                );
                const iconBtn = 'inline-flex h-7 w-7 items-center justify-center rounded-lg border cursor-pointer';
                return (
                  <tr key={t.id} className={`align-top hover:brightness-[0.97] ${OWNERSHIP_ROW_CLASS[tone]}`}>
                    <td className="p-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-bold">{t.unitNumber}</span>
                        {fleetPartners.enabled && (
                          <span className={`inline-flex max-w-full truncate rounded-full border px-1.5 py-0.5 text-[10px] font-semibold ${OWNERSHIP_BADGE_CLASS[tone]}`}>
                            {t.ownershipType === 'PARTNER' ? t.businessPartnerName || (isFr ? 'Partenaire' : 'Partner') : (isFr ? 'Propriétaire' : 'Owner')}
                          </span>
                        )}
                      </div>
                      <div className="mt-0.5 font-mono text-[var(--text-muted)]">{t.plate}</div>
                      <div className="mt-1 lg:hidden"><StatusBadge status={t.status} locale={locale} /></div>
                    </td>
                    <td className="p-2.5 break-words">
                      <div className="font-medium">{[t.year, t.make, t.model].filter(Boolean).join(' ') || '—'}</div>
                      <div className="text-[11px] text-[var(--text-muted)]">{isFr ? t.equipmentType.labelFr : t.equipmentType.labelEn}</div>
                      <div className="mt-0.5 font-mono text-[10px] tracking-tight break-all text-[var(--text-muted)]" title={isFr ? 'NIV / no de série' : 'VIN'}>
                        {t.vin ? <>NIV&nbsp;{t.vin}</> : <span className="italic">{isFr ? 'NIV manquant' : 'No VIN'}</span>}
                      </div>
                      <div className="mt-1 md:hidden">{documents}</div>
                    </td>
                    <td className="p-2.5 break-words">
                      <div>{driverName ?? <span className="text-[var(--text-muted)]">—</span>}</div>
                      <div className="mt-0.5 font-mono text-[11px] text-[var(--text-muted)] break-all">{t.cardHint ?? '—'}</div>
                    </td>
                    <td className="hidden md:table-cell p-2.5">{documents}</td>
                    <td className="hidden lg:table-cell p-2.5"><StatusBadge status={t.status} locale={locale} /></td>
                    <td className="p-2.5">
                      <div className="flex flex-wrap justify-end gap-1">
                        {canTrack && (
                        <Link
                          to={`../map?vehicle=${encodeURIComponent(t.id)}`}
                          relative="path"
                          title={isFr ? 'Voir le trajet du travail en cours sur la carte' : 'Show this truck’s current job route on the map'}
                          aria-label={isFr ? 'Suivre' : 'Track'}
                          className={`${iconBtn} border-blue-200 text-[#2563EB] hover:bg-blue-50`}
                        >
                          <RouteIcon className="h-3.5 w-3.5" />
                        </Link>
                        )}
                        {t.status !== 'IN_GARAGE' && (
                          <button type="button" onClick={() => void truckAction(t.id, 'enter-garage')} title={isFr ? 'Envoyer au garage' : 'Send to garage'} aria-label="Garage" className={`${iconBtn} border-[var(--border)] hover:bg-[var(--bg)]`}>
                            <Wrench className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {(t.status === 'IN_GARAGE' || t.status === 'OUT_OF_SERVICE') && (
                          <button type="button" onClick={() => void truckAction(t.id, 'release')} title={isFr ? 'Libérer' : 'Release'} aria-label={isFr ? 'Libérer' : 'Release'} className={`${iconBtn} border-emerald-600 bg-emerald-600 text-white`}>
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {t.status !== 'OUT_OF_SERVICE' && (
                          <button type="button" onClick={() => void truckAction(t.id, 'out-of-service')} title={isFr ? 'Hors service' : 'Out of service'} aria-label={isFr ? 'Hors service' : 'Out of service'} className={`${iconBtn} border-red-300 text-red-600 hover:bg-red-50`}>
                            <AlertTriangle className="h-3.5 w-3.5" />
                          </button>
                        )}
                        <button type="button" onClick={() => openEditTruck(t)} title={isFr ? 'Modifier' : 'Edit'} aria-label={isFr ? 'Modifier' : 'Edit'} className={`${iconBtn} border-[var(--border)] hover:bg-[var(--bg)]`}>
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget({ id: t.id, label: `${t.unitNumber} (${t.plate})` })}
                          title={isFr ? 'Supprimer' : 'Delete'}
                          aria-label={isFr ? 'Supprimer' : 'Delete'}
                          className={`${iconBtn} border-red-300 text-red-600 hover:bg-red-50`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        )}
      </div>

      <ConfirmDeleteModal
        open={Boolean(deleteTarget)}
        busy={deleting}
        title={isFr ? `Supprimer le véhicule ${deleteTarget?.label ?? ''} ?` : `Delete vehicle "${deleteTarget?.label ?? ''}"?`}
        message={isFr ? 'Êtes-vous sûr de vouloir supprimer ce véhicule de la flotte active ? Les anciens travaux resteront conservés dans l’historique.' : 'Are you sure you want to delete this vehicle from the active fleet? Past jobs and records will remain in history.'}
        confirmLabel={isFr ? 'Oui, supprimer' : 'Yes, Delete'}
        cancelLabel={isFr ? 'Annuler' : 'Cancel'}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void confirmDeleteTruck()}
      />
    </div>
  );
}

export function DriversPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [items, setItems] = useState<
    Array<{
      id: string;
      fullName: string;
      employeeNo: string | null;
      phoneE164: string | null;
      licenceClass: string | null;
      active: boolean;
      user?: { id: string; email: string | null; active: boolean } | null;
    }>
  >([]);
  const [formOpen, setFormOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [editDriverId, setEditDriverId] = useState<string | null>(null);
  const [deleteDriverTarget, setDeleteDriverTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingDriver, setDeletingDriver] = useState(false);
  const [fullName, setFullName] = useState('');
  const [employeeNo, setEmployeeNo] = useState('');
  const [phoneE164, setPhoneE164] = useState('');
  const [licenceClass, setLicenceClass] = useState('1');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  /** Login email the driver had when the edit form was opened ('' = no login yet). */
  const [editOriginalEmail, setEditOriginalEmail] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [credDriverId, setCredDriverId] = useState<string | null>(null);
  const [credEmail, setCredEmail] = useState('');
  const [credPassword, setCredPassword] = useState('');
  /** Files picked while registering a new driver; uploaded right after the driver is saved. */
  const [pendingDriverDocs, setPendingDriverDocs] = useState<PendingDocument[]>([]);
  const [savingDriver, setSavingDriver] = useState(false);

  async function load() {
    if (!accessToken) return;
    const res = await apiFetch<{ items: typeof items }>('/api/v1/drivers', { token: accessToken });
    setItems(res.items);
    setInitialLoading(false);
  }
  useEffect(() => { void load(); }, [accessToken]);

  function openNewDriver() {
    setEditDriverId(null);
    setFullName('');
    setEmployeeNo('');
    setPhoneE164('');
    setLicenceClass('1');
    setEmail('');
    setPassword('');
    setPendingDriverDocs([]);
    setFormOpen((v) => !v);
  }

  function openEditDriver(d: (typeof items)[number]) {
    setEditDriverId(d.id);
    setFullName(d.fullName);
    setEmployeeNo(d.employeeNo ?? '');
    setPhoneE164(d.phoneE164 ?? '');
    setLicenceClass(d.licenceClass ?? '1');
    setEmail(d.user?.email ?? '');
    setEditOriginalEmail(d.user?.email ?? '');
    setPassword('');
    setPendingDriverDocs([]);
    setFormOpen(true);
  }

  async function createDriver(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || savingDriver) return;
    setFeedback(null);
    setSavingDriver(true);
    try {
      if (editDriverId) {
        await apiFetch(`/api/v1/drivers/${editDriverId}`, {
          method: 'PATCH',
          token: accessToken,
          body: JSON.stringify({
            fullName,
            employeeNo: employeeNo || null,
            phoneE164: phoneE164 || null,
            licenceClass: licenceClass || null,
          }),
        });
        const loginEmail = email.trim().toLowerCase();
        const emailChanged = Boolean(loginEmail) && loginEmail !== editOriginalEmail.trim().toLowerCase();
        if (loginEmail && (emailChanged || password)) {
          // New email and/or password: save the login and email the driver (sent from info@dpfleetcore.com).
          const saved = await apiFetch<{ welcomeEmailSent?: boolean; previousEmailNotified?: boolean | null }>(
            `/api/v1/drivers/${editDriverId}/credentials`,
            { method: 'POST', token: accessToken, body: JSON.stringify({ email: loginEmail, password }) },
          );
          if (saved.welcomeEmailSent) {
            setFeedback({
              type: 'ok',
              text: isFr
                ? `Chauffeur mis à jour. Les nouveaux identifiants ont été envoyés par courriel à ${loginEmail}.`
                : `Driver updated. The new login details were emailed to ${loginEmail}.`,
            });
          } else {
            setFeedback({
              type: 'err',
              text: isFr
                ? `Chauffeur mis à jour, mais le courriel n’a pas pu être envoyé à ${loginEmail}. Transmettez-lui ses identifiants vous-même.`
                : `Driver updated, but the email to ${loginEmail} could not be sent. Please share the login details with the driver yourself.`,
            });
          }
        } else {
          setFeedback({ type: 'ok', text: isFr ? 'Chauffeur mis à jour.' : 'Driver updated.' });
        }
      } else {
        const created = await apiFetch<{ id: string; welcomeEmailSent?: boolean | null }>('/api/v1/drivers', {
          method: 'POST',
          token: accessToken,
          body: JSON.stringify({
            fullName,
            employeeNo: employeeNo || null,
            phoneE164: phoneE164 || null,
            licenceClass: licenceClass || null,
            email: email.trim() || null,
            password: password.trim() || null,
          }),
        });
        // Documents chosen while registering are attached now (3 at a time, photos shrunk first).
        if (pendingDriverDocs.length) {
          const { failed } = await uploadEntityDocuments(accessToken, 'driver', created.id, pendingDriverDocs);
          setPendingDriverDocs([]);
          if (failed.length) {
            // Keep the form open on the new driver so the missing files can be added again.
            setEditDriverId(created.id);
            setEditOriginalEmail(email.trim());
            setPassword('');
            setFeedback({
              type: 'err',
              text: isFr
                ? `Chauffeur créé, mais ces fichiers n’ont pas été envoyés : ${failed.join(', ')}. Ajoutez-les de nouveau ci-dessous.`
                : `Driver created, but these files did not upload: ${failed.join(', ')}. Add them again below.`,
            });
            await load();
            return;
          }
        }
        const loginEmail = email.trim();
        if (!loginEmail) {
          setFeedback({ type: 'ok', text: isFr ? 'Chauffeur créé.' : 'Driver created.' });
        } else if (created.welcomeEmailSent) {
          setFeedback({
            type: 'ok',
            text: isFr
              ? `Chauffeur créé. Les identifiants ont été envoyés par courriel à ${loginEmail}.`
              : `Driver created. Login credentials were emailed to ${loginEmail}.`,
          });
        } else {
          setFeedback({
            type: 'err',
            text: isFr
              ? `Chauffeur créé, mais le courriel n’a pas pu être envoyé à ${loginEmail}. Transmettez-lui ses identifiants vous-même.`
              : `Driver created, but the welcome email to ${loginEmail} could not be sent. Please share the login details with the driver yourself.`,
          });
        }
      }
      setEditDriverId(null);
      setFullName('');
      setEmployeeNo('');
      setPhoneE164('');
      setEmail('');
      setPassword('');
      setFormOpen(false);
      await load();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : isFr ? 'Erreur lors de l’enregistrement.' : 'Failed to save driver.',
      });
    } finally {
      setSavingDriver(false);
    }
  }

  async function confirmDeleteDriver() {
    if (!accessToken || !deleteDriverTarget) return;
    setDeletingDriver(true);
    setFeedback(null);
    try {
      await apiFetch(`/api/v1/drivers/${deleteDriverTarget.id}`, { method: 'DELETE', token: accessToken });
      setFeedback({ type: 'ok', text: isFr ? `Chauffeur « ${deleteDriverTarget.name} » supprimé.` : `Driver "${deleteDriverTarget.name}" deleted.` });
      setDeleteDriverTarget(null);
      await load();
    } catch (err) {
      setFeedback({ type: 'err', text: err instanceof Error ? err.message : 'Failed to delete driver.' });
    } finally {
      setDeletingDriver(false);
    }
  }

  async function saveCredentials(e: FormEvent) {
    e.preventDefault();
    if (!accessToken || !credDriverId) return;
    setFeedback(null);
    try {
      const saved = await apiFetch<{ welcomeEmailSent?: boolean }>(`/api/v1/drivers/${credDriverId}/credentials`, {
        method: 'POST',
        token: accessToken,
        body: JSON.stringify({ email: credEmail.trim(), password: credPassword }),
      });
      const loginEmail = credEmail.trim();
      setFeedback(
        saved.welcomeEmailSent
          ? {
              type: 'ok',
              text: isFr
                ? `Identifiants enregistrés et envoyés par courriel à ${loginEmail}.`
                : `Driver login saved and emailed to ${loginEmail}.`,
            }
          : {
              type: 'err',
              text: isFr
                ? `Identifiants enregistrés, mais le courriel n’a pas pu être envoyé à ${loginEmail}. Transmettez-les au chauffeur vous-même.`
                : `Driver login saved, but the email to ${loginEmail} could not be sent. Please share the login details with the driver yourself.`,
            },
      );
      setCredDriverId(null);
      setCredEmail('');
      setCredPassword('');
      await load();
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save credentials.',
      });
    }
  }

  const [driverQ, setDriverQ] = useState('');
  const [driverCategory, setDriverCategory] = useState('');

  const filteredDrivers = items.filter((d) => {
    if (driverCategory === 'with_login' && !d.user?.email) return false;
    if (driverCategory === 'no_login' && d.user?.email) return false;
    if (driverCategory.startsWith('class_') && d.licenceClass !== driverCategory.replace('class_', '')) return false;
    if (!driverQ.trim()) return true;
    const s = driverQ.toLowerCase();
    return `${d.employeeNo ?? ''} ${d.fullName} ${d.phoneE164 ?? ''} ${d.user?.email ?? ''} ${d.licenceClass ?? ''}`.toLowerCase().includes(s);
  });

  return (
    <div className="space-y-5 max-w-7xl mx-auto">
      <PageHeader
        title={isFr ? 'Chauffeurs & Comptes mobiles' : 'Drivers & Mobile Accounts'}
        subtitle={isFr ? 'Créez des profils chauffeurs et attribuez leurs identifiants de connexion au portail mobile.' : 'Create driver profiles and provision their Driver Portal login credentials.'}
        actionLabel={isFr ? 'Ajouter chauffeur' : 'Add Driver'}
        formOpen={formOpen}
        onToggleForm={openNewDriver}
      />

      <KpiStrip
        items={[
          { label: isFr ? 'Total chauffeurs' : 'Total Drivers', value: items.length },
          { label: isFr ? 'Comptes mobiles actifs' : 'Active Portal Logins', value: items.filter((d) => Boolean(d.user?.email)).length },
          { label: isFr ? 'Sans accès portail' : 'Without Login', value: items.filter((d) => !d.user?.email).length },
          { label: isFr ? 'Classe 1' : 'Class 1', value: items.filter((d) => d.licenceClass === '1').length },
        ]}
      />

      <CollapsibleFormPanel
        open={formOpen}
        focusKey={editDriverId}
        title={editDriverId ? (isFr ? 'Modifier le chauffeur' : 'Edit Driver') : isFr ? 'Nouveau chauffeur' : 'Add New Driver'}
        subtitle={isFr ? 'Ajoutez courriel + mot de passe pour un accès immédiat au Portail Chauffeur.' : 'Include email + password for instant Driver Portal access.'}
        onClose={() => setFormOpen(false)}
      >
        <form onSubmit={createDriver} className="grid sm:grid-cols-3 gap-3.5">
          <div>
            <label className={fieldLabel}>{isFr ? 'Nom complet *' : 'Full name *'}</label>
            <input required value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Jean-Luc Gagnon" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? '# Employé' : 'Employee #'}</label>
            <input value={employeeNo} onChange={(e) => setEmployeeNo(e.target.value)} placeholder="DRV-002" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Téléphone' : 'Phone'}</label>
            <input value={phoneE164} onChange={(e) => setPhoneE164(e.target.value)} placeholder="+15145550199" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Classe de permis' : 'Licence Class'}</label>
            <select value={licenceClass} onChange={(e) => setLicenceClass(e.target.value)} className={fieldSelect}>
              {LICENCE_CLASSES.map((c) => <option key={c.value} value={c.value}>{isFr ? c.labelFr : c.labelEn}</option>)}
            </select>
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Courriel de connexion' : 'Driver login email'}</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="driver2@company.ca" className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Mot de passe (min 8 car.)' : 'Password (min 8 chars)'}</label>
            <PasswordInput
              isFr={isFr}
              autoComplete="new-password"
              minLength={email.trim() ? 8 : undefined}
              required={editDriverId ? Boolean(email.trim()) && email.trim().toLowerCase() !== editOriginalEmail.trim().toLowerCase() : Boolean(email.trim())}
              value={password}
              onChange={setPassword}
              placeholder={editDriverId && editOriginalEmail ? (isFr ? 'Laisser vide pour conserver' : 'Leave blank to keep current') : '••••••••'}
            />
            {editDriverId && (
              <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                {isFr
                  ? 'Un nouveau courriel ou mot de passe sera envoyé au chauffeur par courriel.'
                  : 'A new email or password will be emailed to the driver.'}
              </p>
            )}
          </div>
          {accessToken && (
            <EntityDocuments
              owner="driver"
              token={accessToken}
              ownerId={editDriverId}
              isFr={isFr}
              pending={pendingDriverDocs}
              onPendingChange={setPendingDriverDocs}
              className="sm:col-span-3"
            />
          )}
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{isFr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" disabled={savingDriver} className={primaryBtn}>
              {savingDriver
                ? (pendingDriverDocs.length ? (isFr ? 'Envoi des fichiers…' : 'Uploading files…') : (isFr ? 'Enregistrement…' : 'Saving…'))
                : isFr ? 'Enregistrer chauffeur' : 'Save Driver'}
            </button>
          </div>
        </form>
      </CollapsibleFormPanel>

      {feedback && (
        <div className={`rounded-xl px-4 py-2.5 text-xs font-medium border ${feedback.type === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-red-50 border-red-200 text-red-700'}`}>
          {feedback.text}
        </div>
      )}

      <CollapsibleFormPanel
        open={Boolean(credDriverId)}
        focusKey={credDriverId}
        title={isFr ? 'Définir / Réinitialiser accès chauffeur' : 'Set / Reset Driver Portal Login'}
        onClose={() => setCredDriverId(null)}
      >
        <form onSubmit={saveCredentials} className="grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className={fieldLabel}>{isFr ? 'Courriel chauffeur *' : 'Driver email *'}</label>
            <input type="email" required value={credEmail} onChange={(e) => setCredEmail(e.target.value)} className={fieldInput} />
          </div>
          <div>
            <label className={fieldLabel}>{isFr ? 'Nouveau mot de passe (min 8) *' : 'New password (min 8) *'}</label>
            <PasswordInput isFr={isFr} autoComplete="new-password" minLength={8} required value={credPassword} onChange={setCredPassword} />
          </div>
          <div className="flex gap-2">
            <button type="submit" className={primaryBtn}>{isFr ? 'Enregistrer' : 'Save Login'}</button>
            <button type="button" onClick={() => setCredDriverId(null)} className={secondaryBtn}>{isFr ? 'Annuler' : 'Cancel'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      <SearchFilterBar
        query={driverQ}
        onQueryChange={setDriverQ}
        placeholder={isFr ? 'Rechercher nom, #, téléphone, courriel…' : 'Search name, #, phone, email…'}
        category={driverCategory}
        onCategoryChange={setDriverCategory}
        categories={[
          { value: '', label: isFr ? 'Toutes catégories' : 'All categories' },
          { value: 'with_login', label: isFr ? 'Avec compte' : 'Has Portal Login' },
          { value: 'no_login', label: isFr ? 'Sans compte' : 'No Login Yet' },
          { value: 'class_1', label: isFr ? 'Classe 1' : 'Class 1' },
          { value: 'class_2', label: isFr ? 'Classe 2' : 'Class 2' },
          { value: 'class_3', label: isFr ? 'Classe 3' : 'Class 3' },
          { value: 'class_5', label: isFr ? 'Classe 5' : 'Class 5' },
        ]}
        countLabel={`${filteredDrivers.length} ${isFr ? 'chauffeurs' : 'drivers'}`}
      />

      {initialLoading ? (
        <DataLoadingCard label={isFr ? 'Chargement des chauffeurs…' : 'Loading drivers…'} />
      ) : (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-x-auto shadow-2xs">
        <table className="w-full text-xs">
          <thead>
            <tr className="border-b border-[var(--border)] bg-[var(--bg)]/50 text-left text-[var(--text-muted)]">
              <th className="p-3 font-semibold">#</th>
              <th className="p-3 font-semibold">{isFr ? 'Nom' : 'Name'}</th>
              <th className="p-3 font-semibold">{isFr ? 'Téléphone' : 'Phone'}</th>
              <th className="p-3 font-semibold">{isFr ? 'Classe' : 'Class'}</th>
              <th className="p-3 font-semibold">{isFr ? 'Compte de connexion' : 'Portal Login'}</th>
              <th className="p-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border)]">
            {filteredDrivers.map((d) => (
              <tr key={d.id} className="hover:bg-[var(--bg)]/40">
                <td className="p-3 font-mono">{d.employeeNo ?? '—'}</td>
                <td className="p-3 font-semibold">{d.fullName}</td>
                <td className="p-3 font-mono">{d.phoneE164 ?? '—'}</td>
                <td className="p-3">{d.licenceClass ? `Class ${d.licenceClass}` : '—'}</td>
                <td className="p-3 font-mono">
                  {d.user?.email ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">{d.user.email}</span>
                  ) : (
                    <span className="text-[var(--text-muted)]">{isFr ? 'Aucun accès' : 'No login yet'}</span>
                  )}
                </td>
                <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => {
                      setCredDriverId(d.id);
                      setCredEmail(d.user?.email ?? '');
                      setCredPassword('');
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer font-medium"
                  >
                    <KeyRound className="h-3 w-3" />
                    {d.user?.email ? (isFr ? 'Réinitialiser' : 'Reset Login') : isFr ? 'Créer accès' : 'Set Login'}
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditDriver(d)}
                    title={isFr ? 'Modifier' : 'Edit'}
                    className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
                  >
                    <Pencil className="h-3 w-3 inline" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteDriverTarget({ id: d.id, name: d.fullName })}
                    title={isFr ? 'Supprimer' : 'Delete'}
                    className="px-2 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3 inline" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteDriverTarget)}
        busy={deletingDriver}
        title={isFr ? `Supprimer le chauffeur ${deleteDriverTarget?.name ?? ''} ?` : `Delete driver "${deleteDriverTarget?.name ?? ''}"?`}
        message={isFr ? 'Êtes-vous sûr de vouloir supprimer ce chauffeur ? Son accès au portail mobile sera également désactivé.' : 'Are you sure you want to delete this driver? Their mobile portal login will also be deactivated.'}
        confirmLabel={isFr ? 'Oui, supprimer' : 'Yes, Delete'}
        cancelLabel={isFr ? 'Annuler' : 'Cancel'}
        onCancel={() => setDeleteDriverTarget(null)}
        onConfirm={() => void confirmDeleteDriver()}
      />
    </div>
  );
}

export function ClientsPage() {
  const { accessToken, locale } = useAuthStore();
  const isFr = locale === 'fr-CA';
  const [items, setItems] = useState<Array<{ id: string; name: string; billingNotes: string | null; _count: { jobs: number }; lastJobDate?: string | null; jobsInRange?: number | null }>>([]);
  const [clientJobsFrom, setClientJobsFrom] = useState('');
  const [clientJobsTo, setClientJobsTo] = useState('');
  const [clientActivity, setClientActivity] = useState<'' | 'active' | 'dormant'>('');
  const [formOpen, setFormOpen] = useState(false);
  const [initialLoading, setInitialLoading] = useState(true);
  const [editClientId, setEditClientId] = useState<string | null>(null);
  const [deleteClientTarget, setDeleteClientTarget] = useState<{ id: string; name: string } | null>(null);
  const [deletingClient, setDeletingClient] = useState(false);
  const [q, setQ] = useState('');
  const [name, setName] = useState('');
  const [billingNotes, setBillingNotes] = useState('');

  async function load() {
    if (!accessToken) return;
    const params = new URLSearchParams();
    if (clientJobsFrom) params.set('jobsFrom', clientJobsFrom);
    if (clientJobsTo) params.set('jobsTo', clientJobsTo);
    const res = await apiFetch<{ items: typeof items }>(`/api/v1/clients${params.size ? `?${params.toString()}` : ''}`, { token: accessToken });
    setItems(res.items);
    setInitialLoading(false);
  }
  useEffect(() => { void load(); }, [accessToken, clientJobsFrom, clientJobsTo]);

  function openNewClient() {
    setEditClientId(null);
    setName('');
    setBillingNotes('');
    setFormOpen((v) => !v);
  }

  function openEditClient(c: (typeof items)[number]) {
    setEditClientId(c.id);
    setName(c.name);
    setBillingNotes(c.billingNotes ?? '');
    setFormOpen(true);
  }

  async function createClient(e: FormEvent) {
    e.preventDefault();
    if (!accessToken) return;
    const payload = { name, billingNotes: billingNotes || null };
    if (editClientId) {
      await apiFetch(`/api/v1/clients/${editClientId}`, { method: 'PATCH', token: accessToken, body: JSON.stringify(payload) });
    } else {
      await apiFetch('/api/v1/clients', { method: 'POST', token: accessToken, body: JSON.stringify(payload) });
    }
    setEditClientId(null);
    setName('');
    setBillingNotes('');
    setFormOpen(false);
    await load();
  }

  async function confirmDeleteClient() {
    if (!accessToken || !deleteClientTarget) return;
    setDeletingClient(true);
    try {
      await apiFetch(`/api/v1/clients/${deleteClientTarget.id}`, { method: 'DELETE', token: accessToken });
      setDeleteClientTarget(null);
      await load();
    } finally {
      setDeletingClient(false);
    }
  }

  const [clientCategory, setClientCategory] = useState('');
  const [clientNotesFilter, setClientNotesFilter] = useState<'' | 'with' | 'without'>('');
  const [clientSort, setClientSort] = useState<'name_asc' | 'name_desc' | 'jobs_desc' | 'jobs_asc'>('name_asc');
  const filtered = items.filter((c) => {
    if (clientNotesFilter === 'with' && !c.billingNotes?.trim()) return false;
    if ((clientJobsFrom || clientJobsTo) && !c.jobsInRange) return false;
    const activeCutoff = new Date(Date.now() - 90 * 24 * 3_600_000).toISOString().slice(0, 10);
    if (clientActivity === 'active' && !(c.lastJobDate && c.lastJobDate >= activeCutoff)) return false;
    if (clientActivity === 'dormant' && c.lastJobDate && c.lastJobDate >= activeCutoff) return false;
    if (clientNotesFilter === 'without' && c.billingNotes?.trim()) return false;
    if (!q.trim()) return true;
    const s = q.toLowerCase();
    return `${c.name} ${c.billingNotes ?? ''}`.toLowerCase().includes(s);
  }).sort((a, b) => clientSort === 'name_desc' ? b.name.localeCompare(a.name) : clientSort === 'jobs_desc' ? b._count.jobs - a._count.jobs : clientSort === 'jobs_asc' ? a._count.jobs - b._count.jobs : a.name.localeCompare(b.name));

  return (
    <div className="space-y-5 max-w-6xl mx-auto">
      <PageHeader
        title={isFr ? 'Clients & Donneurs d’ordre' : 'Clients & Accounts'}
        subtitle={isFr ? 'Répertoire clients avec notes de facturation et volume de travaux.' : 'Client directory with billing notes and job volume.'}
        actionLabel={isFr ? 'Ajouter client' : 'Add Client'}
        formOpen={formOpen}
        onToggleForm={openNewClient}
      />

      <CollapsibleFormPanel
        open={formOpen}
        focusKey={editClientId}
        title={editClientId ? (isFr ? 'Modifier le client' : 'Edit Client') : isFr ? 'Nouveau client' : 'Add New Client'}
        onClose={() => { setFormOpen(false); setEditClientId(null); }}
      >
        <form onSubmit={createClient} className="grid sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className={fieldLabel}>{isFr ? 'Nom du client *' : 'Client name *'}</label>
            <input required value={name} onChange={(e) => setName(e.target.value)} placeholder="Construction Demix" className={fieldInput} />
          </div>
          <div className="sm:col-span-2">
            <label className={fieldLabel}>{isFr ? 'Notes de facturation' : 'Billing notes'}</label>
            <input value={billingNotes} onChange={(e) => setBillingNotes(e.target.value)} placeholder="Net 30, PO required" className={fieldInput} />
          </div>
          <div className="sm:col-span-3 flex justify-end gap-2 pt-2 border-t border-[var(--border)]">
            <button type="button" onClick={() => setFormOpen(false)} className={secondaryBtn}>{isFr ? 'Annuler' : 'Cancel'}</button>
            <button type="submit" className={primaryBtn}>{isFr ? 'Enregistrer client' : 'Save Client'}</button>
          </div>
        </form>
      </CollapsibleFormPanel>

      <SearchFilterBar
        query={q}
        onQueryChange={setQ}
        placeholder={isFr ? 'Rechercher un client, notes…' : 'Search clients, billing notes…'}
        category={clientCategory}
        onCategoryChange={setClientCategory}
        categories={[
          { value: '', label: isFr ? 'Tous les clients' : 'All clients' },
          { value: 'with_jobs', label: isFr ? 'Avec travaux' : 'With Jobs' },
          { value: 'no_jobs', label: isFr ? 'Sans travaux' : 'No Jobs Yet' },
        ]}
        countLabel={`${filtered.filter((c) => clientCategory === 'with_jobs' ? c._count.jobs > 0 : clientCategory === 'no_jobs' ? c._count.jobs === 0 : true).length} ${isFr ? 'clients' : 'clients'}`}
      />

      <div className="grid sm:grid-cols-5 gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 text-xs">
        <label className="flex flex-col gap-1"><span className="text-[10px] font-semibold text-[var(--text-muted)]">{isFr ? 'Travaux du' : 'Jobs from'}</span><input type="date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={clientJobsFrom} onChange={(e) => setClientJobsFrom(e.target.value)} /></label>
        <label className="flex flex-col gap-1"><span className="text-[10px] font-semibold text-[var(--text-muted)]">{isFr ? 'Travaux au' : 'Jobs to'}</span><input type="date" className="px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={clientJobsTo} onChange={(e) => setClientJobsTo(e.target.value)} /></label>
        <select className="self-end px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={clientActivity} onChange={(e) => setClientActivity(e.target.value as '' | 'active' | 'dormant')} aria-label={isFr ? 'Activité' : 'Activity'}>
          <option value="">{isFr ? 'Toute activité' : 'Any activity'}</option>
          <option value="active">{isFr ? 'Actifs (travail ≤ 90 jours)' : 'Active (job in last 90 days)'}</option>
          <option value="dormant">{isFr ? 'Inactifs (> 90 jours)' : 'Dormant (no job in 90 days)'}</option>
        </select>
        <select className="self-end px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={clientNotesFilter} onChange={(e) => setClientNotesFilter(e.target.value as '' | 'with' | 'without')} aria-label={isFr ? 'Notes de facturation' : 'Billing notes'}>
          <option value="">{isFr ? 'Toutes les notes de facturation' : 'All billing notes'}</option>
          <option value="with">{isFr ? 'Avec notes de facturation' : 'With billing notes'}</option>
          <option value="without">{isFr ? 'Sans notes de facturation' : 'Without billing notes'}</option>
        </select>
        <select className="self-end px-2.5 py-1.5 rounded-lg border border-[var(--border)] bg-[var(--surface)]" value={clientSort} onChange={(e) => setClientSort(e.target.value as typeof clientSort)} aria-label={isFr ? 'Trier' : 'Sort'}>
          <option value="name_asc">{isFr ? 'Nom A → Z' : 'Name A → Z'}</option>
          <option value="name_desc">{isFr ? 'Nom Z → A' : 'Name Z → A'}</option>
          <option value="jobs_desc">{isFr ? 'Plus de travaux' : 'Most jobs'}</option>
          <option value="jobs_asc">{isFr ? 'Moins de travaux' : 'Fewest jobs'}</option>
        </select>
      </div>
      {initialLoading ? (
        <DataLoadingCard label={isFr ? 'Chargement des clients…' : 'Loading clients…'} />
      ) : (
      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg)]/50 text-left text-[var(--text-muted)]">
                <th className="p-3 font-semibold">{isFr ? 'Nom' : 'Name'}</th>
                <th className="p-3 font-semibold">{isFr ? 'Travaux' : 'Jobs'}</th>
                <th className="p-3 font-semibold">{isFr ? 'Dernier travail' : 'Last job'}</th>
                <th className="p-3 font-semibold">{isFr ? 'Notes de facturation' : 'Billing Notes'}</th>
                <th className="p-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {filtered
                .filter((c) => (clientCategory === 'with_jobs' ? c._count.jobs > 0 : clientCategory === 'no_jobs' ? c._count.jobs === 0 : true))
                .map((c) => (
                <tr key={c.id} className="hover:bg-[var(--bg)]/40">
                  <td className="p-3 font-semibold">{c.name}</td>
                  <td className="p-3 font-mono">{c._count.jobs}{c.jobsInRange != null ? <span className="text-[10px] text-[var(--text-muted)]"> ({c.jobsInRange} {isFr ? 'période' : 'in range'})</span> : null}</td>
                  <td className="p-3 font-mono">{c.lastJobDate ?? '—'}</td>
                  <td className="p-3 text-[var(--text-muted)]">{c.billingNotes ?? '—'}</td>
                  <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => openEditClient(c)}
                      title={isFr ? 'Modifier' : 'Edit'}
                      className="px-2 py-1 rounded-lg border border-[var(--border)] hover:bg-[var(--bg)] cursor-pointer"
                    >
                      <Pencil className="h-3 w-3 inline" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteClientTarget({ id: c.id, name: c.name })}
                      title={isFr ? 'Supprimer' : 'Delete'}
                      className="px-2 py-1 rounded-lg border border-red-300 text-red-600 hover:bg-red-50 cursor-pointer"
                    >
                      <Trash2 className="h-3 w-3 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      )}

      <ConfirmDeleteModal
        open={Boolean(deleteClientTarget)}
        busy={deletingClient}
        title={isFr ? `Supprimer le client ${deleteClientTarget?.name ?? ''} ?` : `Delete client "${deleteClientTarget?.name ?? ''}"?`}
        message={isFr ? 'Êtes-vous sûr de vouloir supprimer ce client ? Ses anciens travaux resteront conservés dans l’historique.' : 'Are you sure you want to delete this client? Past jobs and records will remain in history.'}
        confirmLabel={isFr ? 'Oui, supprimer' : 'Yes, Delete'}
        cancelLabel={isFr ? 'Annuler' : 'Cancel'}
        onCancel={() => setDeleteClientTarget(null)}
        onConfirm={() => void confirmDeleteClient()}
      />
    </div>
  );
}
