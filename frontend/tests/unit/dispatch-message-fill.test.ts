/**
 * New Job form ← pasted client message: what gets filled, and the rule that a field the
 * dispatcher already edited is only replaced after confirmation.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseDispatchMessage } from '../../src/shared/dispatch-message/parse.ts';
import { dirtyFields, planFill, tr, withoutConflicts, type FormValues } from '../../src/features/dispatch-message/fill.ts';

const EXAMPLE_B = "LUNDI 30 NOVEMBRE 2026  26-076  ADM-STAT CHARLIE BOUL STUART GRAHAM SUD,DORVAL  ALEXIS GRAVEL  2X3ESS 6H00 VIDE AU 8 MONTÉE ST-ISIDORE, MERCIER POUR EXCAVATION DE AB / TRACÉ QUEBEC / DOMPER À DJL CARIGNAN  À L'Heure\n\nROXBORO";
const JOB_TYPES = ['Excavation', 'Asphalte/Planage', 'Béton liquide', 'Gros calibre', 'Double', 'Neige'];
const ctx = { today: '2026-11-28', timezone: 'America/Toronto', clients: [{ id: 'c-rox', name: 'Roxboro' }, { id: 'c-dar', name: 'Darche' }] };

const blank: FormValues = {
  clientId: 'c-dar', clientReference: '', jobDate: '2026-11-28', startTime: '07:00', truckQuantity: 1, truckType: 'Semi 3 Axle',
  location: '', foremanName: '', pickupLocation: '', materialText: '', dumpLocation: '', jobType: 'Excavation', billingMethod: 'by_hour', instructions: '',
};

test('paste Example B into a fresh form → fields filled, no confirmation needed', () => {
  const r = parseDispatchMessage(EXAMPLE_B, ctx);
  const plan = planFill(r, blank, dirtyFields(blank, blank), { jobTypes: JOB_TYPES });
  assert.deepEqual(plan.conflicts, []);
  assert.equal(plan.values.clientId, 'c-rox');
  assert.equal(plan.values.clientReference, '26-076');
  assert.equal(plan.values.jobDate, '2026-11-30');
  assert.equal(plan.values.startTime, '06:00');
  assert.equal(plan.values.truckQuantity, 2);
  assert.equal(plan.values.foremanName, 'Alexis Gravel');
  assert.equal(plan.confidence.foremanName, 'medium');
  assert.equal(plan.values.jobType, 'Excavation');
  assert.equal(plan.values.billingMethod, 'by_hour');
  assert.ok(String(plan.values.dumpLocation).includes('DJL Carignan'));
  assert.ok(plan.sources.clientReference);
  assert.equal('materialText' in plan.values, false); // absent in the message → untouched
});

test('a field the dispatcher edited is reported as a conflict, and kept if they decline', () => {
  const edited: FormValues = { ...blank, startTime: '05:30', clientReference: 'MINE' };
  const plan = planFill(parseDispatchMessage(EXAMPLE_B, ctx), edited, dirtyFields(edited, blank), { jobTypes: JOB_TYPES });
  assert.deepEqual(plan.conflicts.sort(), ['clientReference', 'startTime']);
  const declined = withoutConflicts(plan);
  assert.equal('startTime' in declined.values, false);
  assert.equal('clientReference' in declined.values, false);
  assert.equal(declined.values.jobDate, '2026-11-30'); // untouched fields still filled
});

test('an edited field that already equals the parsed value is not a conflict', () => {
  const edited: FormValues = { ...blank, startTime: '06:00' };
  const plan = planFill(parseDispatchMessage(EXAMPLE_B, ctx), edited, dirtyFields(edited, blank), { jobTypes: JOB_TYPES });
  assert.deepEqual(plan.conflicts, []);
});

test('job type outside the form list is not filled', () => {
  const r = parseDispatchMessage(EXAMPLE_B, ctx);
  const plan = planFill(r, blank, new Set(), { jobTypes: ['Neige'] });
  assert.equal('jobType' in plan.values, false);
});

test('labels come from both catalogues', () => {
  assert.equal(tr('fr-CA', 'dispatchMessage.fill'), 'Remplir');
  assert.equal(tr('en-CA', 'dispatchMessage.fill'), 'Fill');
  assert.equal(tr('fr-CA', 'dispatchMessage.createClient', { name: 'X' }), 'Créer le client « X »');
});
