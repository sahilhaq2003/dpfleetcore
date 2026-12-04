/**
 * Printable sub-contracting agreement (opens in a new window, then Print / Save as PDF).
 * Self-contained HTML so it prints the same in every browser, independent of the app's styles.
 */
export interface ContractDocData {
  number: string;
  status: string;
  workDate: string;
  workTime: string | null;
  clientName: string | null;
  workPlace: string | null;
  jobNumberRef: string | null;
  productComment: string | null;
  mode: string;
  quantity: string | null;
  rate: string | null;
  terms: string | null;
  notes: string | null;
  createdAt: string;
}
export interface ContractParty {
  name: string;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  businessNumber?: string | null;
  gstNumber?: string | null;
  qstNumber?: string | null;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

export const MODE_LABEL: Record<string, { en: string; fr: string; unitEn: string; unitFr: string }> = {
  by_hour: { en: 'By the hour', fr: 'À l’heure', unitEn: 'hours', unitFr: 'heures' },
  by_ton: { en: 'By the tonne', fr: 'À la tonne', unitEn: 'tonnes', unitFr: 'tonnes' },
  voyage: { en: 'Per trip', fr: 'Au voyage', unitEn: 'trips', unitFr: 'voyages' },
};

export function defaultTerms(fr: boolean): string {
  return fr
    ? [
        '1. Objet — Le sous-traitant exécute les travaux décrits ci-dessus avec ses propres équipements, véhicules et chauffeurs qualifiés.',
        '2. Tarif et paiement — Les travaux sont payés au tarif indiqué, selon les heures, voyages ou tonnes confirmés par les billets signés. Les factures sont payables dans les 30 jours suivant leur réception.',
        '3. Assurances et conformité — Le sous-traitant maintient en vigueur une assurance responsabilité et une assurance véhicule, les immatriculations et permis requis, et respecte les exigences de la SAAQ, de la CNESST et toute loi applicable.',
        '4. Sécurité — Le sous-traitant respecte les règles de sécurité du chantier et les directives du client sur place.',
        '5. Entrepreneur indépendant — Le sous-traitant agit à titre d’entrepreneur indépendant; aucune relation d’emploi n’est créée.',
        '6. Confidentialité — Les informations sur le client et les tarifs demeurent confidentielles.',
        '7. Annulation — Chaque partie peut annuler avec un préavis raisonnable avant le début des travaux.',
      ].join('\n')
    : [
        '1. Scope — The Sub-contractor performs the work described above with its own equipment, vehicles and qualified drivers.',
        '2. Rate and payment — Work is paid at the rate stated above, based on the hours, trips or tonnes confirmed by signed tickets. Invoices are payable within 30 days of receipt.',
        '3. Insurance and compliance — The Sub-contractor keeps valid liability and vehicle insurance, registrations and permits in force, and complies with SAAQ, CNESST and all applicable laws.',
        '4. Safety — The Sub-contractor follows the site safety rules and the client’s instructions on site.',
        '5. Independent contractor — The Sub-contractor acts as an independent contractor; no employment relationship is created.',
        '6. Confidentiality — Client and pricing information remain confidential.',
        '7. Cancellation — Either party may cancel with reasonable notice before the work starts.',
      ].join('\n');
}

export function contractTotal(quantity: string | null, rate: string | null): number | null {
  const q = Number(quantity ?? NaN);
  const r = Number(rate ?? NaN);
  return Number.isFinite(q) && Number.isFinite(r) ? Math.round(q * r * 100) / 100 : null;
}

export function openContractDocument(opts: {
  contract: ContractDocData;
  sub: ContractParty;
  company: { name: string; legalName?: string | null };
  fr: boolean;
  locale: string;
  currency: string;
}) {
  const { contract: c, sub, company, fr, locale, currency } = opts;
  const money = (n: number) => new Intl.NumberFormat(locale, { style: 'currency', currency: currency || 'CAD' }).format(n);
  const date = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString(locale, { dateStyle: 'long' });
  const mode = MODE_LABEL[c.mode] ?? MODE_LABEL.by_hour!;
  const total = contractTotal(c.quantity, c.rate);
  const t = (en: string, frText: string) => (fr ? frText : en);
  const row = (label: string, value: string | null | undefined) =>
    value ? `<tr><th>${esc(label)}</th><td>${esc(value)}</td></tr>` : '';
  const party = (p: ContractParty, title: string) => `
    <div class="party">
      <div class="party-title">${esc(title)}</div>
      <div class="party-name">${esc(p.name)}</div>
      ${p.contactName ? `<div>${esc(p.contactName)}</div>` : ''}
      ${p.address ? `<div>${esc(p.address)}</div>` : ''}
      ${p.phone || p.email ? `<div>${esc([p.phone, p.email].filter(Boolean).join(' · '))}</div>` : ''}
      ${p.businessNumber ? `<div class="muted">${t('Business no. (NEQ)', 'NEQ')}: ${esc(p.businessNumber)}</div>` : ''}
      ${p.gstNumber ? `<div class="muted">${t('GST', 'TPS')}: ${esc(p.gstNumber)}</div>` : ''}
      ${p.qstNumber ? `<div class="muted">${t('QST', 'TVQ')}: ${esc(p.qstNumber)}</div>` : ''}
    </div>`;
  const companyName = company.name || 'DP FleetCore';
  const terms = (c.terms?.trim() || defaultTerms(fr)).split(/\n+/).map((l) => `<p>${esc(l)}</p>`).join('');

  const html = `<!doctype html><html lang="${fr ? 'fr-CA' : 'en-CA'}"><head><meta charset="utf-8" />
<title>${esc(c.number)} — ${esc(t('Sub-contracting agreement', 'Contrat de sous-traitance'))}</title>
<style>
  @page { size: A4; margin: 16mm 15mm; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Inter, Arial, sans-serif; color: #0f172a; font-size: 12px; line-height: 1.5; margin: 0; padding: 24px; background: #f1f5f9; }
  .page { max-width: 820px; margin: 0 auto; background: #fff; padding: 36px 40px; border-radius: 8px; box-shadow: 0 4px 24px rgba(15,23,42,.08); }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 3px solid #0f172a; padding-bottom: 14px; }
  .brand { font-size: 20px; font-weight: 800; letter-spacing: -.01em; }
  .brand-sub { color: #64748b; font-size: 11px; }
  .doc { text-align: right; }
  .doc-title { font-size: 15px; font-weight: 700; text-transform: uppercase; letter-spacing: .06em; }
  .doc-no { font-family: Consolas, monospace; font-size: 13px; font-weight: 700; margin-top: 2px; }
  .badge { display: inline-block; margin-top: 6px; padding: 2px 8px; border-radius: 999px; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .05em; background: #e2e8f0; color: #334155; }
  h2 { font-size: 11px; text-transform: uppercase; letter-spacing: .08em; color: #475569; margin: 22px 0 8px; }
  .parties { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; margin-top: 18px; }
  .party { border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; }
  .party-title { font-size: 10px; text-transform: uppercase; letter-spacing: .08em; color: #64748b; font-weight: 700; }
  .party-name { font-size: 14px; font-weight: 700; margin: 2px 0 4px; }
  .muted { color: #64748b; font-size: 11px; }
  table.details { width: 100%; border-collapse: collapse; }
  table.details th, table.details td { text-align: left; padding: 7px 10px; border-bottom: 1px solid #e2e8f0; vertical-align: top; }
  table.details th { width: 34%; color: #475569; font-weight: 600; background: #f8fafc; }
  .amount { margin-top: 12px; display: flex; justify-content: flex-end; }
  .amount div { border: 2px solid #0f172a; border-radius: 8px; padding: 8px 14px; text-align: right; }
  .amount span { display: block; font-size: 10px; text-transform: uppercase; letter-spacing: .06em; color: #475569; }
  .amount b { font-size: 18px; }
  .terms p { margin: 0 0 6px; }
  .sign { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 36px; }
  .sign div { border-top: 1px solid #0f172a; padding-top: 6px; font-size: 11px; color: #334155; }
  .sign .who { font-weight: 700; color: #0f172a; }
  footer { margin-top: 28px; color: #94a3b8; font-size: 10px; text-align: center; }
  .toolbar { max-width: 820px; margin: 0 auto 12px; display: flex; justify-content: flex-end; gap: 8px; }
  .toolbar button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 0; background: #2563eb; color: #fff; font-weight: 700; cursor: pointer; }
  @media print { body { background: #fff; padding: 0; } .page { box-shadow: none; padding: 0; border-radius: 0; } .toolbar { display: none; } }
</style></head><body>
<div class="toolbar"><button onclick="window.print()">${esc(t('Print / Save as PDF', 'Imprimer / PDF'))}</button></div>
<div class="page">
  <header>
    <div><div class="brand">${esc(companyName)}</div>${company.legalName && company.legalName !== companyName ? `<div class="brand-sub">${esc(company.legalName)}</div>` : ''}</div>
    <div class="doc">
      <div class="doc-title">${esc(t('Sub-contracting agreement', 'Contrat de sous-traitance'))}</div>
      <div class="doc-no">${esc(c.number)}</div>
      <div class="muted">${esc(t('Issued', 'Émis le'))} ${esc(date(c.createdAt))}</div>
      <span class="badge">${esc(c.status)}</span>
    </div>
  </header>

  <div class="parties">
    ${party({ name: companyName }, t('Contractor (client of the agreement)', 'Donneur d’ouvrage'))}
    ${party(sub, t('Sub-contractor', 'Sous-traitant'))}
  </div>

  <h2>${esc(t('Work details', 'Détails des travaux'))}</h2>
  <table class="details">
    ${row(t('Date of work', 'Date des travaux'), date(c.workDate))}
    ${row(t('Time', 'Heure'), c.workTime)}
    ${row(t('Client / site owner', 'Client'), c.clientName)}
    ${row(t('Place', 'Lieu'), c.workPlace)}
    ${row(t('Job number', 'No de travail'), c.jobNumberRef)}
    ${row(t('Product / material', 'Produit / matériau'), c.productComment)}
    ${row(t('Billing basis', 'Mode de facturation'), fr ? mode.fr : mode.en)}
    ${row(t('Estimated quantity', 'Quantité estimée'), c.quantity ? `${Number(c.quantity).toLocaleString(locale)} ${fr ? mode.unitFr : mode.unitEn}` : null)}
    ${row(t('Rate', 'Tarif'), c.rate ? `${money(Number(c.rate))} / ${fr ? mode.unitFr.replace(/s$/, '') : mode.unitEn.replace(/s$/, '')}` : null)}
    ${row(t('Notes', 'Notes'), c.notes)}
  </table>
  ${total !== null ? `<div class="amount"><div><span>${esc(t('Estimated amount (before taxes)', 'Montant estimé (avant taxes)'))}</span><b>${esc(money(total))}</b></div></div>` : ''}

  <h2>${esc(t('Terms and conditions', 'Conditions'))}</h2>
  <div class="terms">${terms}</div>

  <div class="sign">
    <div><div class="who">${esc(companyName)}</div>${esc(t('Name, signature and date', 'Nom, signature et date'))}</div>
    <div><div class="who">${esc(sub.name)}</div>${esc(t('Name, signature and date', 'Nom, signature et date'))}</div>
  </div>
  <footer>${esc(c.number)} · ${esc(companyName)} · ${esc(t('Generated with DP FleetCore', 'Généré avec DP FleetCore'))}</footer>
</div>
</body></html>`;

  const win = window.open('', '_blank');
  if (!win) return false;
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  return true;
}
