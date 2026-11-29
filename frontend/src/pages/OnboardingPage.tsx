import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { CheckCircle2, ArrowRight, Building2, Truck, Users, UserPlus } from 'lucide-react';
import { apiFetch } from '../services/api/client.ts';
import { useAuthStore } from '../stores/authStore.ts';

export function OnboardingPage() {
  const { companySlug } = useParams();
  const { accessToken, user, locale } = useAuthStore();
  const navigate = useNavigate();
  const isFr = locale === 'fr-CA';
  const [step, setStep] = useState(1);
  const [completed, setCompleted] = useState<number[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRole, setInviteRole] = useState('DISPATCHER_ADMIN');
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    void apiFetch<{ currentStep: number; completedSteps: number[] }>('/api/v1/company/onboarding', { token: accessToken })
      .then((p) => {
        setStep(p.currentStep || 1);
        setCompleted(Array.isArray(p.completedSteps) ? p.completedSteps : []);
      })
      .catch(() => undefined);
  }, [accessToken]);

  async function saveStep(nextStep: number, markDone: number, finish = false) {
    if (!accessToken) return;
    const nextCompleted = [...new Set([...completed, markDone])];
    setCompleted(nextCompleted);
    setStep(nextStep);
    await apiFetch('/api/v1/company/onboarding', {
      method: 'PATCH',
      token: accessToken,
      body: JSON.stringify({ currentStep: nextStep, completedSteps: nextCompleted, complete: finish }),
    });
    if (finish) navigate(`/app/${companySlug ?? user?.activeCompany?.slug}/dashboard`);
  }

  async function inviteStaff() {
    if (!accessToken || !inviteEmail || !inviteName) return;
    const res = await apiFetch<{ activationLink?: string }>('/api/v1/company/invitations', {
      method: 'POST',
      token: accessToken,
      body: JSON.stringify({ email: inviteEmail, displayName: inviteName, roleKey: inviteRole }),
    });
    setInviteLink(res.activationLink ?? 'Invitation created');
    setInviteEmail('');
    setInviteName('');
  }

  const slug = companySlug ?? user?.activeCompany?.slug ?? 'veloce-transport';

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">{isFr ? 'Configuration de votre espace entreprise' : 'Company Workspace Onboarding'}</h1>
        <p className="text-xs text-[var(--text-muted)]">
          {user?.activeCompany?.legalName} · <span className="font-mono">/app/{slug}</span>
        </p>
      </div>

      <div className="grid grid-cols-4 gap-2 text-xs">
        {[
          { n: 1, icon: Building2, label: isFr ? '1. Profil' : '1. Profile' },
          { n: 2, icon: Truck, label: isFr ? '2. Flotte' : '2. Fleet' },
          { n: 3, icon: UserPlus, label: isFr ? '3. Équipe' : '3. Invite Staff' },
          { n: 4, icon: CheckCircle2, label: isFr ? '4. Prêt' : '4. Complete' },
        ].map((s) => (
          <button
            key={s.n}
            type="button"
            onClick={() => setStep(s.n)}
            className={`p-3 rounded-xl border text-left flex items-center gap-2 cursor-pointer ${
              step === s.n ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)] font-semibold' : 'border-[var(--border)] bg-[var(--surface)]'
            }`}
          >
            <s.icon className="h-4 w-4 shrink-0" />
            <span className="truncate">{s.label}</span>
          </button>
        ))}
      </div>

      <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 space-y-4 text-xs">
        {step === 1 && (
          <>
            <h2 className="text-sm font-semibold">{isFr ? 'Profil & préférences opérationnelles' : 'Company Profile & Operational Preferences'}</h2>
            <p className="text-[var(--text-muted)]">
              {isFr ? 'Votre espace est isolé dans MySQL avec les paramètres par défaut (fr-CA, CAD, America/Toronto, semaine dimanche–samedi).' : 'Your workspace is isolated in MySQL with default settings (fr-CA, CAD, America/Toronto, Sunday–Saturday week).'}
            </p>
            <button type="button" onClick={() => void saveStep(2, 1)} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-semibold cursor-pointer">
              {isFr ? 'Continuer → Flotte' : 'Continue → Fleet'}
            </button>
          </>
        )}

        {step === 2 && (
          <>
            <h2 className="text-sm font-semibold">{isFr ? 'Ajouter camions, chauffeurs et clients' : 'Add Trucks, Drivers, and Clients'}</h2>
            <p className="text-[var(--text-muted)]">
              {isFr ? 'Aucune donnée fictive n’est injectée dans un nouvel espace. Utilisez vos modules dédiés pour ajouter votre flotte réelle.' : 'No fake records are inserted into a newly approved workspace. Use your modules to add real trucks, drivers, and clients.'}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => navigate(`/app/${slug}/trucks`)} className="px-3 py-2 rounded-lg border border-[var(--border)] font-medium cursor-pointer"><Truck className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Gérer les camions' : 'Manage Trucks'}</button>
              <button type="button" onClick={() => navigate(`/app/${slug}/drivers`)} className="px-3 py-2 rounded-lg border border-[var(--border)] font-medium cursor-pointer"><Users className="h-3.5 w-3.5 inline mr-1" />{isFr ? 'Gérer les chauffeurs' : 'Manage Drivers'}</button>
            </div>
            <button type="button" onClick={() => void saveStep(3, 2)} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-semibold cursor-pointer">
              {isFr ? 'Continuer → Inviter votre équipe' : 'Continue → Invite Staff'}
            </button>
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="text-sm font-semibold">{isFr ? 'Inviter vos employés' : 'Invite Company Staff'}</h2>
            <div className="grid sm:grid-cols-3 gap-2.5">
              <input value={inviteName} onChange={(e) => setInviteName(e.target.value)} placeholder={isFr ? 'Nom complet' : 'Full name'} className="px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent" />
              <input type="email" value={inviteEmail} onChange={(e) => setInviteEmail(e.target.value)} placeholder="email@company.ca" className="px-3 py-2 rounded-lg border border-[var(--border)] bg-transparent" />
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} className="px-2.5 py-2 rounded-lg border border-[var(--border)] bg-[var(--surface)]">
                <option value="COMPANY_ADMIN">Company Admin</option>
                <option value="DISPATCHER_ADMIN">Dispatcher</option>
                <option value="OFFICE_STAFF">Office Staff</option>
                <option value="DRIVER">Driver</option>
                <option value="GARAGE_SUPERVISOR">Garage Supervisor</option>
                <option value="MANAGEMENT">Management</option>
              </select>
            </div>
            <button type="button" onClick={() => void inviteStaff()} className="px-3.5 py-2 rounded-lg border border-[var(--primary)] text-[var(--primary)] font-semibold cursor-pointer">
              {isFr ? 'Générer l’invitation' : 'Create Invitation'}
            </button>
            {inviteLink && <div className="p-2.5 rounded-lg bg-[var(--bg)] font-mono break-all text-[11px]">{inviteLink}</div>}
            <div>
              <button type="button" onClick={() => void saveStep(4, 3)} className="px-4 py-2 rounded-lg bg-[var(--primary)] text-white font-semibold cursor-pointer">
                {isFr ? 'Continuer → Finaliser' : 'Continue → Finish'}
              </button>
            </div>
          </>
        )}

        {step >= 4 && (
          <>
            <h2 className="text-sm font-semibold text-[var(--success)]">{isFr ? 'Votre espace DP FleetCore est prêt !' : 'Your DP FleetCore Workspace is Ready!'}</h2>
            <button type="button" onClick={() => void saveStep(7, 4, true)} className="px-5 py-2.5 rounded-xl bg-[var(--success)] text-white font-semibold flex items-center gap-2 cursor-pointer">
              {isFr ? 'Ouvrir mon tableau de bord flotte' : 'Open My Fleet Dashboard'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}
