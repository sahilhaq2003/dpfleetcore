/**
 * Paste dispatch message → New Job form. Golden examples A/B/C (verbatim client messages)
 * plus synthetic variants. Absent data must stay null: nothing is invented.
 */
import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseDispatchMessage, type ParseContext, type ParseResult } from '../../src/domain/dispatch-message/parse.ts';
import { fold } from '../../src/domain/sms/text.ts';

const fx = JSON.parse(readFileSync(new URL('../fixtures/dispatch-messages.json', import.meta.url), 'utf8')) as Record<'A' | 'B' | 'C', string>;
const ctx: ParseContext = {
  today: '2026-11-28',
  timezone: 'America/Toronto',
  clients: [
    { id: 'c-darche', name: 'Darche' },
    { id: 'c-roxboro', name: 'Roxboro', aliases: ['Excavation Roxboro'] },
    { id: 'c-loiselle', name: 'Loiselle' },
    { id: 'c-demix', name: 'Demix' },
  ],
};
const parse = (t: string, c: ParseContext = ctx): ParseResult => parseDispatchMessage(t, c);
/** Accent-, case- and spacing-insensitive equality. */
const same = (actual: string | null, expected: string): void =>
  assert.equal(fold(actual ?? '').replace(/[\s.,]+/g, ' ').trim(), fold(expected).replace(/[\s.,]+/g, ' ').trim());

function assertSpansInside(r: ParseResult, text: string): void {
  for (const f of Object.values(r.fields)) {
    if (f.source) assert.ok(f.source.start >= 0 && f.source.end <= text.length && f.source.end > f.source.start);
  }
}

describe('golden A — Darche', () => {
  const r = parse(fx.A);
  const f = r.fields;
  test('matches §3', () => {
    assert.equal(f.clientId.value, 'c-darche');
    assert.equal(f.clientJobRef.value, '26-086');
    assert.equal(f.jobDate.value, '2026-11-30');
    assert.equal(f.startTime.value, '06:00');
    assert.equal(f.truckQuantity.value, 2);
    assert.equal(f.truckType.value, '3 essieux hybride');
    same(f.siteLocation.value, 'Bombardier, 400 boul. de la Côte-Vertu, Dorval');
    assert.equal(f.siteContact.value, null);
    same(f.pickupLocation.value, 'DJL Laval');
    assert.equal(f.material.value, 'MG-20B');
    assert.equal(f.dumpLocation.value, null);
    assert.equal(f.jobType.value, null);
    assert.equal(f.billingMethod.value, 'by_hour');
    assert.equal(f.instructions.value, null);
  });
  test('nothing meaningful left unparsed; spans point into the original text', () => {
    assert.deepEqual(r.unparsed, []);
    assertSpansInside(r, fx.A);
    const s = f.clientJobRef.source!;
    assert.equal(fx.A.slice(s.start, s.end).includes('26-086'), true);
  });
});

describe('golden B — Roxboro (single line)', () => {
  const r = parse(fx.B);
  const f = r.fields;
  test('matches §3', () => {
    assert.equal(f.clientId.value, 'c-roxboro');
    assert.equal(f.clientJobRef.value, '26-076');
    assert.equal(f.jobDate.value, '2026-11-30');
    assert.equal(f.startTime.value, '06:00');
    assert.equal(f.truckQuantity.value, 2);
    assert.equal(f.truckType.value, '3 essieux (3ESS)');
    same(f.siteLocation.value, 'ADM-STAT Charlie, boul. Stuart Graham Sud, Dorval');
    assert.equal(f.siteContact.value, 'Alexis Gravel');
    assert.equal(f.siteContact.confidence, 'medium');
    same(f.pickupLocation.value, '8 montée St-Isidore, Mercier');
    assert.equal(f.material.value, null);
    same(f.dumpLocation.value, 'DJL Carignan');
    assert.equal(f.jobType.value, 'Excavation');
    assert.equal(f.billingMethod.value, 'by_hour');
    same(f.instructions.value, 'Excavation de AB / tracé Québec');
  });
  test('3ESS mapping is flagged provisional (D-02)', () => {
    assert.ok(r.warnings.includes('dispatchMessage.warning.truckMappingProvisional'));
    assert.deepEqual(r.unparsed, []);
    assertSpansInside(r, fx.B);
  });
});

describe('golden C — Loiselle', () => {
  const r = parse(fx.C);
  const f = r.fields;
  test('matches §3', () => {
    assert.equal(f.clientId.value, 'c-loiselle');
    assert.equal(f.clientJobRef.value, '26106');
    assert.equal(f.jobDate.value, '2026-11-30');
    assert.equal(f.startTime.value, '06:30');
    assert.equal(f.truckQuantity.value, 1);
    assert.equal(f.truckType.value, 'Flow Boy');
    same(f.siteLocation.value, '1040 boul. des Érables, Valleyfield');
    assert.equal(f.siteContact.value, 'Bruno Blais');
    assert.equal(f.pickupLocation.value, null);
    same(f.material.value, 'Dolomite 100-200 mm');
    assert.equal(f.dumpLocation.value, null);
    assert.equal(f.jobType.value, null);
    assert.equal(f.billingMethod.value, null);
    assert.equal(f.instructions.value, 'PAS DE CHANDAIL AVEC CAPUCHON');
  });
  test('safety note kept verbatim, nothing lost', () => {
    assert.deepEqual(r.unparsed, []);
    assertSpansInside(r, fx.C);
  });
});

describe('extractor variants', () => {
  test('date formats: 30novembre, 30 NOVEMBRE, 30 nov, 30/11 — accent/case-insensitive', () => {
    for (const t of ['30novembre 2026', '30 NOVEMBRE 2026', '30 nov 2026', 'Lundi 30 nov 2026', '30/11/2026', '30 Novembré 2026']) {
      assert.equal(parse(`${t}\n1 x 10 roues 7h`).fields.jobDate.value, '2026-11-30', t);
    }
  });
  test('missing year → nearest future date, medium confidence', () => {
    const r = parse('15 janvier 2 x 10 roues 7h00');
    assert.equal(r.fields.jobDate.value, '2027-01-15');
    assert.equal(r.fields.jobDate.confidence, 'medium');
    assert.equal(r.fields.jobDate.warning, 'sms.reason.yearMissing');
  });
  test('demain / aujourd\'hui are relative to ctx.today', () => {
    assert.equal(parse('demain 6h 3 x 10 roues').fields.jobDate.value, '2026-11-29');
    assert.equal(parse("aujourd'hui 6h 3 x 10 roues").fields.jobDate.value, '2026-11-28');
  });
  test('DD/MM ambiguous date is flagged low', () => {
    const r = parse('05/12/2026 1 x 10 roues 7h');
    assert.equal(r.fields.jobDate.confidence, 'low');
    assert.ok(r.warnings.includes('sms.reason.dayMonthOrder'));
  });
  test('weekday that contradicts the date is flagged', () => {
    const r = parse('MARDI 30 NOVEMBRE 2026 2X3ESS 6H00');
    assert.equal(r.fields.jobDate.confidence, 'low');
    assert.ok(r.warnings.includes('sms.reason.weekdayMismatch'));
  });
  test('time formats → 24h HH:mm', () => {
    for (const [t, v] of [['6:00', '06:00'], ['6h00', '06:00'], ['6H00', '06:00'], ['6h30', '06:30'], ['6h', '06:00'], ['pour 13:15', '13:15']] as const) {
      assert.equal(parse(`30 nov 2026 1 x 10 roues ${t}`).fields.startTime.value, v, t);
    }
  });
  test('two different times → blank + warning, never a pick', () => {
    const r = parse('30 nov 2026 1 x 10 roues 6h00 et 14h00');
    assert.equal(r.fields.startTime.value, null);
    assert.ok(r.warnings.includes('sms.reason.multipleTimes'));
  });
  test('truck dictionary: 3 x 10 roues, 3 semi 3ss, 12 roues, toile', () => {
    let f = parse('3 x 10 roues 7h').fields;
    assert.equal(f.truckQuantity.value, 3);
    assert.equal(f.truckType.value, '10 roues');
    f = parse('3 semi 3ss 7h').fields;
    assert.equal(f.truckQuantity.value, 3);
    assert.equal(f.truckType.value, '3 essieux (3ESS)');
    assert.equal(parse('2 x 12 roues').fields.truckType.value, '12 roues');
    assert.equal(parse('1 toile 7h').fields.truckType.value, 'Toile');
  });
  test('billing: à la tonne, au tonnage, au voyage, à voyage', () => {
    assert.equal(parse('2 x 10 roues à la tonne').fields.billingMethod.value, 'by_ton');
    assert.equal(parse('2 x 10 roues au tonnage').fields.billingMethod.value, 'by_ton');
    assert.equal(parse('2 x 10 roues au voyage').fields.billingMethod.value, 'voyage');
    assert.equal(parse('2 x 10 roues à voyage').fields.billingMethod.value, 'voyage');
  });
  test('client not in master data → null id, detected name, warning', () => {
    const r = parse('30 nov 2026\n2 x 10 roues 7h\n\nCONSTRUCTION BIDON');
    assert.equal(r.fields.clientId.value, null);
    assert.equal(r.detectedClientName, 'CONSTRUCTION BIDON');
    assert.ok(r.warnings.includes('dispatchMessage.warning.clientNotFound'));
  });
  test('client matched through an alias, accent/case-insensitive', () => {
    assert.equal(parse('30 nov 2026 2 x 10 roues 7h\nexcavation roxboro').fields.clientId.value, 'c-roxboro');
  });
  test('English message', () => {
    const f = parse('Tomorrow 7:00 am, 2 x 10-wheeler, 123 rue Main, Laval. Hourly. Thanks! Demix').fields;
    assert.equal(f.jobDate.value, '2026-11-29');
    assert.equal(f.startTime.value, '07:00');
    assert.equal(f.truckQuantity.value, 2);
    assert.equal(f.truckType.value, '10 roues');
    assert.equal(f.billingMethod.value, 'by_hour');
    assert.equal(f.clientId.value, 'c-demix');
    same(f.siteLocation.value, '123 rue Main, Laval');
  });
  test('extra emoji and blank lines change nothing', () => {
    const noisy = `🚚🚚\n\n\n${fx.C.replace('Valleyfield', 'Valleyfield 👍')}\n\n🙏`;
    const a = parse(fx.C).fields;
    const b = parse(noisy).fields;
    for (const k of Object.keys(a) as (keyof typeof a)[]) assert.deepEqual(b[k].value, a[k].value, k);
  });
  test('message with no address → site blank, no invented values', () => {
    const f = parse('30 nov 2026 2 x 10 roues 7h à l\'heure').fields;
    assert.equal(f.siteLocation.value, null);
    assert.equal(f.pickupLocation.value, null);
    assert.equal(f.dumpLocation.value, null);
    assert.equal(f.clientJobRef.value, null);
    assert.equal(f.siteContact.value, null);
    assert.equal(f.material.value, null);
    assert.equal(f.clientId.value, null);
  });
  test('empty input', () => {
    const r = parse('   ');
    for (const f of Object.values(r.fields)) assert.equal(f.value, null);
    assert.deepEqual(r.unparsed, []);
  });
  test('unknown fragments are reported, not dropped', () => {
    const r = parse('30 nov 2026 2 x 10 roues 7h\nappeler le gardien en arrivant\nDARCHE');
    assert.ok(r.unparsed.some((u) => /gardien/i.test(u)) || /gardien/i.test(r.fields.instructions.value ?? ''));
  });
  test('NFD input: spans still point into the original string', () => {
    const t = fx.C.normalize('NFD');
    const r = parse(t);
    same(r.fields.siteLocation.value, '1040 boul. des Érables, Valleyfield');
    const s = r.fields.clientJobRef.source!;
    assert.equal(t.slice(s.start, s.end), '26106');
  });
});
