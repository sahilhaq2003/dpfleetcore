/**
 * Copies the browser-safe subset of backend domain modules and i18n catalogues
 * into `frontend/src/shared/` and `frontend/src/locales/`.
 *
 * Backend (`backend/src/domain` and `backend/src/i18n`) is authoritative.
 * Usage:
 *   node scripts/sync-shared-to-frontend.ts          # write/update frontend copies
 *   node scripts/sync-shared-to-frontend.ts --check  # verify frontend copies match backend
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, posix, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HEADER = '// GENERATED — edit in backend/src/domain, then run npm run sync:frontend\n';

export const SHARED_DOMAIN_FILES = [
  'time/zone.ts',
  'time/engine.ts',
  'time/countryZones.ts',
  'status/assignment.ts',
  'status/workflows.ts',
  'rbac/permissions.ts',
  'money/decimal.ts',
  'money/billing.ts',
  'export/tabular.ts',
  'export/jobBillsSheet.ts',
  'fleet/vin.ts',
  'fleet/partners.ts',
  'sms/text.ts',
  'sms/dictionaries.ts',
  'sms/extract.ts',
  'dispatch-message/parse.ts',
  'dispatch-message/language.ts',
] as const;

export const LOCALE_FILES = ['fr-CA.json', 'en-CA.json'] as const;

const backendDir = resolve(fileURLToPath(new URL('..', import.meta.url)));
const frontendDir = resolve(backendDir, '../frontend');
const checkOnly = process.argv.includes('--check');

const copiedSet = new Set<string>(SHARED_DOMAIN_FILES);
const IMPORT_RE = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?['"]([^'"]+)['"]/g;

function verifyImportsAreCopied(relFile: string, source: string): void {
  const fromDir = posix.dirname(relFile);
  for (const match of source.matchAll(IMPORT_RE)) {
    const spec = match[1]!;
    if (!spec.startsWith('.')) {
      throw new Error(`Browser-safe module ${relFile} has non-relative import "${spec}"`);
    }
    const target = posix.normalize(posix.join(fromDir, spec));
    if (!copiedSet.has(target)) {
      throw new Error(`Browser-safe module ${relFile} imports "${spec}" -> "${target}", which is NOT in SHARED_DOMAIN_FILES`);
    }
  }
}

const drifted: string[] = [];

for (const rel of SHARED_DOMAIN_FILES) {
  const srcPath = resolve(backendDir, 'src/domain', rel);
  const dstPath = resolve(frontendDir, 'src/shared', rel);
  const srcText = readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');
  verifyImportsAreCopied(rel, srcText);
  const expected = HEADER + srcText;

  if (checkOnly) {
    const actual = existsSync(dstPath) ? readFileSync(dstPath, 'utf8').replace(/\r\n/g, '\n') : null;
    if (actual !== expected) drifted.push(`frontend/src/shared/${rel}`);
  } else {
    mkdirSync(dirname(dstPath), { recursive: true });
    writeFileSync(dstPath, expected, 'utf8');
  }
}

for (const file of LOCALE_FILES) {
  const srcPath = resolve(backendDir, 'src/i18n', file);
  const dstPath = resolve(frontendDir, 'src/locales', file);
  const expected = readFileSync(srcPath, 'utf8').replace(/\r\n/g, '\n');

  if (checkOnly) {
    const actual = existsSync(dstPath) ? readFileSync(dstPath, 'utf8').replace(/\r\n/g, '\n') : null;
    if (actual !== expected) drifted.push(`frontend/src/locales/${file}`);
  } else {
    mkdirSync(dirname(dstPath), { recursive: true });
    writeFileSync(dstPath, expected, 'utf8');
  }
}

if (checkOnly) {
  if (drifted.length > 0) {
    console.error('Frontend shared/locale copies are out of sync with backend:');
    for (const f of drifted) console.error(`  - ${f}`);
    console.error('Run: cd backend && npm run sync:frontend');
    process.exit(1);
  }
  console.log(`sync check passed (${SHARED_DOMAIN_FILES.length} shared modules + ${LOCALE_FILES.length} locales in sync)`);
} else {
  console.log(`synced ${SHARED_DOMAIN_FILES.length} shared modules + ${LOCALE_FILES.length} locales to frontend/`);
}
