import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../../src/app.ts';
import { prisma } from '../../src/config/prisma.ts';

const app = createApp();
const runId = Date.now().toString(36);
const testOwnerEmail = `owner-${runId}@tenant-b.test`;

let superAdminToken = '';
let companyAToken = '';
let companyBToken = '';
let companyBId = '';
let appId = '';
let appRef = '';
let verifyToken = '';
let activationToken = '';

describe('Multi-Tenant SaaS End-to-End & Security Isolation (MySQL)', () => {
  test('01. Public application submission & duplicate prevention', async () => {
    const res = await request(app)
      .post('/api/v1/public/company-applications')
      .send({
        legalName: `Tenant B Transport ${runId}`,
        country: 'CA',
        provinceOrState: 'QC',
        city: 'Montréal',
        companyEmail: `info-${runId}@tenant-b.test`,
        companyPhone: '+15145550199',
        fleetInformation: { trucks: 5, drivers: 6, officeStaff: 1, locations: 1 },
        proposedOwnerFirstName: 'Jean',
        proposedOwnerLastName: 'Test',
        proposedOwnerEmail: testOwnerEmail,
        proposedOwnerPhone: '+15145550198',
        preferredLanguage: 'fr-CA',
        consentAccepted: true,
      });

    assert.equal(res.status, 201);
    assert.ok(res.body.applicationReference.startsWith('VF-APP-'));
    assert.equal(res.body.status, 'EMAIL_VERIFICATION_PENDING');
    appRef = res.body.applicationReference;
    verifyToken = res.body.devVerificationToken;
    assert.ok(verifyToken);

    // Duplicate application blocked
    const dup = await request(app)
      .post('/api/v1/public/company-applications')
      .send({
        legalName: `Tenant B Transport ${runId}`,
        country: 'CA',
        companyEmail: `info-${runId}@tenant-b.test`,
        companyPhone: '+15145550199',
        fleetInformation: { trucks: 5, drivers: 6 },
        proposedOwnerFirstName: 'Jean',
        proposedOwnerLastName: 'Test',
        proposedOwnerEmail: testOwnerEmail,
        proposedOwnerPhone: '+15145550198',
        consentAccepted: true,
      });
    assert.equal(dup.status, 409);
  });

  test('02. Email verification & single-use token rejection', async () => {
    const ok = await request(app)
      .post('/api/v1/public/company-applications/verify-email')
      .send({ token: verifyToken });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.status, 'PENDING_REVIEW');

    // Reusing token must fail
    const reuse = await request(app)
      .post('/api/v1/public/company-applications/verify-email')
      .send({ token: verifyToken });
    assert.equal(reuse.status, 400);
  });

  test('03. Platform Super Admin approval & duplicate approval block', async () => {
    const login = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'superadmin@veloce.local', password: process.env.PLATFORM_ADMIN_PASSWORD ?? 'VeloceAdmin2026!' });
    assert.equal(login.status, 200);
    assert.equal(login.body.user.isPlatformAdmin, true);
    superAdminToken = login.body.accessToken;

    const list = await request(app)
      .get(`/api/v1/platform/applications?q=${encodeURIComponent(appRef)}`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(list.status, 200);
    appId = list.body.items[0].id;
    assert.ok(appId);

    const approve = await request(app)
      .post(`/api/v1/platform/applications/${appId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(approve.status, 201);
    companyBId = approve.body.company.id;
    activationToken = approve.body.activationToken;
    assert.ok(companyBId && activationToken);

    // Duplicate approval must fail with 409
    const dupApprove = await request(app)
      .post(`/api/v1/platform/applications/${appId}/approve`)
      .set('Authorization', `Bearer ${superAdminToken}`);
    assert.equal(dupApprove.status, 409);
  });

  test('04. Company Owner activation & single-use token enforcement', async () => {
    const act = await request(app)
      .post('/api/v1/auth/activate-invitation')
      .send({ token: activationToken, password: 'TenantBPassword2026!', preferredLanguage: 'fr-CA', acceptTerms: true });
    assert.equal(act.status, 200);
    companyBToken = act.body.accessToken;
    assert.equal(act.body.user.activeCompany.id, companyBId);

    const reuse = await request(app)
      .post('/api/v1/auth/activate-invitation')
      .send({ token: activationToken, password: 'TenantBPassword2026!', preferredLanguage: 'fr-CA', acceptTerms: true });
    assert.equal(reuse.status, 400);
  });

  test('05. Cross-Tenant Data Isolation, Direct IDOR Block & Privilege Escalation Block', async () => {
    const loginA = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@veloce.local', password: 'Veloce2026!' });
    assert.equal(loginA.status, 200);
    companyAToken = loginA.body.accessToken;

    const trucksA = await request(app).get('/api/v1/trucks').set('Authorization', `Bearer ${companyAToken}`);
    assert.equal(trucksA.status, 200);
    assert.ok(trucksA.body.items.length >= 2, 'Company A should have its seeded trucks');
    const companyATruckId = trucksA.body.items[0].id;

    // Company B starts with 0 trucks (no data leakage from Company A!)
    const trucksB = await request(app).get('/api/v1/trucks').set('Authorization', `Bearer ${companyBToken}`);
    assert.equal(trucksB.status, 200);
    assert.equal(trucksB.body.items.length, 0);

    // Direct IDOR attack: Company B trying to read Company A's truck by ID
    const idor = await request(app)
      .get(`/api/v1/trucks/${companyATruckId}`)
      .set('Authorization', `Bearer ${companyBToken}`);
    assert.equal(idor.status, 404);

    // Privilege escalation: Company B owner trying to access Platform Admin portal
    const esc = await request(app)
      .get('/api/v1/platform/dashboard')
      .set('Authorization', `Bearer ${companyBToken}`);
    assert.equal(esc.status, 403);
  });

  test('06. Company Suspension & Reactivation', async () => {
    const susp = await request(app)
      .post(`/api/v1/platform/companies/${companyBId}/suspend`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Automated suspension test' });
    assert.equal(susp.status, 200);

    // Company B requests must now be rejected with 403 COMPANY_SUSPENDED
    const blocked = await request(app).get('/api/v1/dashboard').set('Authorization', `Bearer ${companyBToken}`);
    assert.equal(blocked.status, 403);
    assert.equal(blocked.body.error.code, 'COMPANY_SUSPENDED');

    // Reactivate Company B
    const react = await request(app)
      .post(`/api/v1/platform/companies/${companyBId}/reactivate`)
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({ reason: 'Automated reactivation test' });
    assert.equal(react.status, 200);

    const restored = await request(app).get('/api/v1/dashboard').set('Authorization', `Bearer ${companyBToken}`);
    assert.equal(restored.status, 200);
    assert.equal(restored.body.companyId, companyBId);

    await prisma.$disconnect();
  });
});
