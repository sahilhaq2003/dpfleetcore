/**
 * FMJ Transport fleet import — trucks with default driver, fuel card and ownership.
 *
 * Safety:
 *  - The tenant is resolved ONLY through the admin account pro@fmjtransport.ca: that user must
 *    have exactly one ACTIVE owner/admin membership, in an ACTIVE company. Nothing else is touched.
 *  - Dry-run by default. Writing needs BOTH `--apply` and `--confirm=<companyId>` (the id the
 *    dry-run prints), so a run can never land on a tenant nobody looked at.
 *  - Idempotent: trucks are reconciled by plate/unit; a second run reports "unchanged".
 *  - Conflicts (plate and unit pointing at different trucks, or a unit already used by another
 *    plate) are reported and skipped, never guessed.
 *  - Drivers are only linked on an exact (case/accent-insensitive) name match. Near matches are
 *    shown as suggestions. New driver records are created only with `--create-missing-drivers`.
 *
 * Usage (from backend/):
 *   npx tsx scripts/import-fmj-fleet.ts                                   # preview
 *   npx tsx scripts/import-fmj-fleet.ts --apply --confirm=<companyId>     # write
 *   npx tsx scripts/import-fmj-fleet.ts --apply --confirm=<companyId> --create-missing-drivers
 *
 * Source: FMJ fleet list (screenshot supplied by the client, transcribed below). Values flagged in
 * DATA_NOTES are uncertain and should be confirmed with FMJ; they stay editable in the Fleet screen.
 */
import { Prisma, PrismaClient, RoleKey, TruckStatus } from '@prisma/client';
import { ulid } from 'ulid';
import { isVinFormatValid, vinCheckDigitOk, vinModelYear } from '../src/domain/fleet/vin.ts';

try { process.loadEnvFile(); } catch { /* environment may already be configured */ }

const TARGET_EMAIL = 'pro@fmjtransport.ca';
const ADMIN_ROLES: RoleKey[] = [RoleKey.COMPANY_OWNER, RoleKey.COMPANY_ADMIN, RoleKey.ADMIN];
const NEW_TRUCK_EQUIPMENT_CODE = 'SEMI_3SS';

type FleetRow = {
  year: number; make: string; model: string; plate: string; unit: string;
  driver?: string; card?: string; partner?: 'Abdul' | 'Elie';
};

/**
 * VIN ("NO. DE SERIE") per unit, from FMJ's registration sheet. That sheet's NUMBER column is not
 * always the unit number, so each VIN was matched by the "(ABDUL nn)" label, by the sheet number
 * where year + model also agree, or by a unique year + make/model in this fleet. Every VIN passes
 * the format + check-digit test and its model year (10th character) equals the truck's year.
 */
const VINS: Record<string, string> = {
  '#02': '1NKZLP0XXMJ970618', // sheet 2  · 2021 KW T880
  '#03': '1NKZL40X6MJ972493', // sheet 3  · 2021 KW T880
  '#04': '1NKZL40X1MJ972496', // sheet 4  · 2021 KW T880
  '#07': '1FVHG3DV3LHLP3209', // sheet 7  · 2020 Freightliner
  '#24': '1NKZL40X3NJ988460', // sheet 12 · "KW T880 (ABDUL 24)"
  '#25': '1NKZL40X7NJ988459', // sheet 13 · "(ABDUL 25)" — sheet reads "INKZL…": letter I corrected to 1 (check digit confirms)
  '#27': '3BKDL40X6NF989384', // sheet 17 · "KW T800 (ABDUL 27)"
  '#30': '1NKZL40X1PJ998925', // sheet 18 · "KW T880 (ABDUL 30)"
  '#33': '3BKDL40X3NF988497', // sheet 14 · "KW T800 (ABDUL)" — the remaining 2022 Abdul truck
  '#10': '1NPTLP0X3KD668597', // sheet 9  · 2019 Peterbilt "367" — the other 2019 Peterbilt (#12) is the "567 - SEMI"
  '#12': '1XPCD40X3KD276009', // sheet 10 · 2019 Peterbilt 567 - SEMI
  '#17': '5KKHBPDV7PLUB7503', // sheet 21 · 2023 Western Star 47XSB
  '#55': '5KKHBWFM7PLNR4815', // sheet 19 · 2023 Western Star X49
  '#34': '5KKHBPDV4RLVD1574', // sheet 33 · 2024 Western Star 47X
  '#32': '2NKBL50X9CM954410', // sheet 34 · 2012 Kenworth T440
  '#35': '1XKWD40X0LR957445', // sheet 39 · 2020 Kenworth W900L
  '#41': '1NKZLP0X7KJ959833', // sheet 42 · 2019 Kenworth T880
  '#42': '3BJHBPDV6TDWT5196', // sheet 44 · 2026 Western Star 47X
  '#49': '1NKZL40X5PJ953129', // sheet 45 · 2023 Kenworth T880 (the other 2023 T880 is "ABDUL 30")
  '#14': '5KKHBWDV3TLWF5238', // sheet 46 · 2026 Western Star 49X
};

/** Not imported: the VIN could not be read/validated or could not be tied to one truck. */
const VINS_ON_HOLD: string[] = [
  '#06 (2018 KW T880): sheet 5 "1NKLP0X6JJ992353" has 16 characters',
  '#207 (2012 Volvo VN): sheet 11 "4V4NC9EHCN561090" has 16 characters',
  '#08 (2020 Freightliner): sheet 8 "1FVHG3DV3LHLP3203" fails the check digit (9th char should be 2)',
  '#48 (2016 Peterbilt 567): sheet 43 "1NPCLP0Z2GD305747" fails the check digit (9th char should be 0)',
  '#31 / #46 (2024 Western Star 49X): sheet 31 "5KKHBPFMLUY5815" has 15 characters; sheet 38 "5KKHBWDV4RPVH2869" is valid but which truck?',
  '#09 / #37 / #39 (2021 KW T800): only two VINs on the sheet (40: 1NKDL40X3MR974889, 41: 1NKDL40X1MR974888) for three trucks',
  'Not in the fleet list: sheet 15/16 VITALI (2022), trailers 20/22/35/36, 24 Dodge Ram, 25 Mercedes, 32 Range Rover',
];

const fleet: FleetRow[] = [
  { year: 2021, make: 'Kenworth', model: 'T800', plate: 'L906824', unit: '#09', driver: 'Sylvie', card: 'PETRO #00056' },
  { year: 2021, make: 'Kenworth', model: 'T880', plate: 'LE79920', unit: '#02', driver: 'Jana', card: 'PETRO #00164' },
  { year: 2021, make: 'Kenworth', model: 'T880', plate: 'LE52540', unit: '#04', driver: 'Rodose', card: 'PETRO #00048' },
  { year: 2021, make: 'Kenworth', model: 'T880', plate: 'LE81168', unit: '#03', driver: 'Suji', card: 'PETRO #00015' },
  { year: 2018, make: 'Kenworth', model: 'T880', plate: 'L996768', unit: '#06', driver: 'Stéphane Vincent', card: 'PETRO #00021' },
  { year: 2020, make: 'Freightliner', model: '', plate: 'L844071', unit: '#08', driver: 'Normand', card: 'PETRO #00003' },
  { year: 2020, make: 'Freightliner', model: '', plate: 'LE42088', unit: '#07', driver: 'Akila', card: 'PETRO #00154' },
  { year: 2019, make: 'Peterbilt', model: '567', plate: 'L843943', unit: '#10', driver: 'Lumbywe', card: 'PETRO #00158' },
  { year: 2019, make: 'Peterbilt', model: '567 - Semi', plate: 'L928749', unit: '#12', driver: 'Michel Melancon', card: 'PETRO #00243' },
  { year: 2012, make: 'Volvo', model: 'VN', plate: 'L909591', unit: '#207', driver: 'Luc Lacroix', card: 'PETRO #00016' },
  { year: 2022, make: 'Kenworth', model: 'T880', plate: 'L896451', unit: '#24', driver: 'Steve', card: 'AMEX (92055)', partner: 'Abdul' },
  { year: 2022, make: 'Kenworth', model: 'T880', plate: 'L896453', unit: '#25', driver: 'Alain', card: 'AMEX (92018)', partner: 'Abdul' },
  { year: 2022, make: 'Kenworth', model: 'T880', plate: 'L950798', unit: '#33', driver: 'Saju', card: 'AMEX (1127)', partner: 'Abdul' },
  { year: 2022, make: 'Kenworth', model: 'T880', plate: 'L954881', unit: '#27', driver: 'Tattoo', card: 'AMEX (92075)', partner: 'Abdul' },
  { year: 2023, make: 'Kenworth', model: 'T880', plate: 'L940058', unit: '#30', partner: 'Elie' },
  { year: 2023, make: 'Western Star', model: '49X', plate: 'L935802', unit: '#55', driver: 'Papi', card: 'PETRO #00158', partner: 'Elie' },
  { year: 2023, make: 'Western Star', model: '47XSB', plate: 'L975213', unit: '#17', partner: 'Elie' },
  { year: 2024, make: 'Western Star', model: '49X', plate: 'L954542', unit: '#31', driver: 'France', card: 'VISA (3143) / AMEX 069' },
  { year: 2024, make: 'Western Star', model: '47X', plate: 'L995744', unit: '#34', driver: 'JC Plouff', card: 'PETRO #00244' },
  { year: 2012, make: 'Kenworth', model: 'T440', plate: 'L553282', unit: '#32', driver: 'Jean Pierre Cyr', card: 'PETRO #00026' },
  { year: 2024, make: 'Western Star', model: '49X', plate: 'L993252', unit: '#46', driver: 'Richard M.', card: 'AMEX (2510)' },
  { year: 2020, make: 'Kenworth', model: 'W900L', plate: 'LE13904', unit: '#35', driver: 'Luis', card: 'PETRO #00152' },
  { year: 2021, make: 'Kenworth', model: 'T800', plate: 'L735895', unit: '#37', driver: 'Michel Chartier', card: 'PETRO' },
  { year: 2021, make: 'Kenworth', model: 'T800', plate: 'L830300', unit: '#39', driver: 'Michel Guerin', card: 'AMEX (91135)' },
  { year: 2019, make: 'Kenworth', model: 'T880', plate: 'LE55582', unit: '#41', driver: 'Mike Gagnon', card: 'VISA (1319)' },
  { year: 2016, make: 'Peterbilt', model: '567', plate: 'LE72713', unit: '#48', driver: 'Daniel Labrosse', card: 'PETRO #00049' },
  { year: 2026, make: 'Western Star', model: '47X', plate: 'LE74316', unit: '#42', driver: 'Jonny', card: 'PETRO #00155' },
  { year: 2023, make: 'Kenworth', model: 'T880', plate: 'L961153', unit: '#49', driver: 'Mike Lafreniere', card: 'PETRO #00116' },
  { year: 2026, make: 'Western Star', model: '49X', plate: 'LE66375', unit: '#14', driver: 'Peter', card: 'PETRO #00156' },
];

/**
 * Values to confirm with FMJ. Found by cross-checking the list against the billing workbook
 * (docs/Dulan.xlsx, CAMION + SUPPLIER columns) and against itself. Nothing here was changed.
 */
const DATA_NOTES: Record<string, string> = {
  '#10': 'Fuel card PETRO #00158 is also listed on #55 — one of them is probably wrong.',
  '#55': 'Fuel card PETRO #00158 duplicates #10; plate L935802 never appears in the billing workbook.',
  '#37': 'Fuel card is "PETRO" with no card number.',
  '#31': 'Two cards listed ("VISA (3143) / AMEX 069"); stored as written.',
  '#46': 'Plate L993252 never appears in the billing workbook.',
  '#30': 'No default driver or fuel card in the list.',
  '#17': 'No default driver or fuel card in the list.',
  '#09': 'Workbook bills this plate mostly as "DRIVER - OMAR" (Sylvie Dion only 6×).',
  '#06': 'Workbook bills this plate mostly as "DRIVER - DOMINIQUE" (Stéphane Vincent 48×).',
  '#207': 'Workbook bills this plate mostly as "DRIVER - KAID" (Luc Lacroix 45×).',
  '#27': 'Driver "Tattoo" is a nickname; workbook bills this plate as "DRIVER - STEPHANE DUMONT".',
  '#48': 'Workbook bills this plate mostly as "DRIVER - CHRISTIAN OUIMET" (Daniel Labrosse 2×).',
  '#04': 'Driver "Rodose"; workbook supplier is "9400-5063 QUEBEC INC (ROSE)" — spelling to confirm.',
  '#12': 'Model written "567 - Semi".',
  '#10 VIN': 'Registration sheet says Peterbilt "367"; the fleet list says 567.',
  '#27 VIN': 'VIN 3BKDL… is a Kenworth T800; the fleet list says T880.',
  '#33 VIN': 'VIN 3BKDL… is a Kenworth T800; the fleet list says T880.',
  '#30 VIN': 'Registration sheet labels this truck "ABDUL 30"; the fleet list says Elie owns #30.',
};

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.\s]+/g, ' ').trim();
const plateKey = (s: string) => s.replace(/[\s-]/g, '').toUpperCase();
const unitKey = (s: string) => s.replace(/^#/, '').replace(/^0+(?=\d)/, '').trim().toUpperCase();

const prisma = new PrismaClient();

async function resolveTenant() {
  const user = await prisma.user.findUnique({
    where: { email: TARGET_EMAIL },
    include: { memberships: { include: { company: true } } },
  });
  if (!user) throw new Error(`Target admin ${TARGET_EMAIL} was not found.`);
  const adminMemberships = user.memberships.filter((m) => m.status === 'ACTIVE' && ADMIN_ROLES.includes(m.roleKey));
  if (adminMemberships.length === 0) throw new Error(`${TARGET_EMAIL} has no ACTIVE owner/admin membership.`);
  if (adminMemberships.length > 1) {
    throw new Error(`${TARGET_EMAIL} is an active admin of ${adminMemberships.length} companies (${adminMemberships.map((m) => m.company.slug).join(', ')}); refusing to guess.`);
  }
  const membership = adminMemberships[0]!;
  if (membership.company.status !== 'ACTIVE') throw new Error(`Company ${membership.company.slug} is ${membership.company.status}, not ACTIVE.`);
  return { user, membership, company: membership.company };
}

type Plan = {
  row: FleetRow;
  action: 'create' | 'update' | 'unchanged' | 'conflict' | 'skipped-deleted';
  truckId?: string;
  changes: string[];
  driver: { id: string; name: string } | 'create' | 'none' | 'unmatched';
  suggestion?: string;
  conflict?: string;
};

async function main() {
  const apply = process.argv.includes('--apply');
  const createMissingDrivers = process.argv.includes('--create-missing-drivers');
  const confirm = process.argv.find((a) => a.startsWith('--confirm='))?.slice('--confirm='.length);

  const { user, membership, company } = await resolveTenant();
  const companyId = company.id;
  console.log('Target tenant (resolved via admin account):');
  console.table([{ adminEmail: user.email, role: membership.roleKey, companyId, slug: company.slug, legalName: company.legalName, status: company.status }]);

  if (apply && confirm !== companyId) {
    throw new Error(`--apply needs --confirm=${companyId} (the company id printed above). Run the dry-run first and check it is FMJ.`);
  }

  const [drivers, trucks, equipmentType] = await Promise.all([
    prisma.driver.findMany({ where: { companyId }, select: { id: true, fullName: true, active: true } }),
    prisma.truck.findMany({ where: { companyId } }),
    prisma.equipmentType.findUnique({ where: { code: NEW_TRUCK_EQUIPMENT_CODE } }),
  ]);
  if (!equipmentType) throw new Error(`Equipment type ${NEW_TRUCK_EQUIPMENT_CODE} is missing. Run the core seed first.`);

  // VINs must be valid, belong to a listed unit, and match the truck's model year.
  for (const [unit, vin] of Object.entries(VINS)) {
    const row = fleet.find((f) => f.unit === unit);
    if (!row) throw new Error(`VIN for unknown unit ${unit}.`);
    if (!isVinFormatValid(vin) || !vinCheckDigitOk(vin)) throw new Error(`VIN ${vin} (${unit}) is not valid.`);
    if (vinModelYear(vin, 2027) !== row.year) throw new Error(`VIN ${vin} model year ${vinModelYear(vin, 2027)} ≠ ${unit} year ${row.year}.`);
  }
  if (new Set(Object.values(VINS)).size !== Object.keys(VINS).length) throw new Error('The same VIN is listed for two units.');

  // Duplicate checks inside the list itself.
  const seenPlates = new Map<string, string>();
  const seenUnits = new Map<string, string>();
  for (const row of fleet) {
    const p = plateKey(row.plate); const u = unitKey(row.unit);
    if (seenPlates.has(p)) throw new Error(`Plate ${row.plate} is listed twice (${seenPlates.get(p)} and ${row.unit}).`);
    if (seenUnits.has(u)) throw new Error(`Unit ${row.unit} is listed twice.`);
    seenPlates.set(p, row.unit); seenUnits.set(u, row.unit);
  }

  const activeDrivers = drivers.filter((d) => d.active);
  const plans: Plan[] = fleet.map((row) => {
    const byPlate = trucks.find((t) => plateKey(t.plate) === plateKey(row.plate));
    const byUnit = trucks.find((t) => unitKey(t.unitNumber) === unitKey(row.unit));

    let driver: Plan['driver'] = 'none';
    let suggestion: string | undefined;
    if (row.driver) {
      const exact = activeDrivers.filter((d) => norm(d.fullName) === norm(row.driver!));
      if (exact.length === 1) driver = { id: exact[0]!.id, name: exact[0]!.fullName };
      else {
        driver = createMissingDrivers ? 'create' : 'unmatched';
        const near = activeDrivers.filter((d) => norm(d.fullName).split(' ').includes(norm(row.driver!).split(' ')[0]!));
        if (exact.length > 1) suggestion = `ambiguous: ${exact.length} drivers named "${row.driver}"`;
        else if (near.length) suggestion = `similar: ${near.map((d) => d.fullName).join(', ')}`;
      }
    }

    if (byPlate && byUnit && byPlate.id !== byUnit.id) {
      return { row, action: 'conflict', changes: [], driver, suggestion, conflict: `plate ${row.plate} is truck ${byPlate.unitNumber}, unit ${row.unit} is plate ${byUnit.plate}` };
    }
    if (!byPlate && byUnit) {
      return { row, action: 'conflict', changes: [], driver, suggestion, conflict: `unit ${row.unit} already exists with plate ${byUnit.plate}` };
    }
    const vin = VINS[row.unit] ?? null;
    const byVin = vin ? trucks.find((t) => t.vin === vin) : undefined;
    if (byVin && byVin.id !== byPlate?.id) {
      return { row, action: 'conflict', changes: [], driver, suggestion, conflict: `VIN ${vin} is already on truck ${byVin.unitNumber} (${byVin.plate})` };
    }
    const existing = byPlate;
    if (!existing) return { row, action: 'create', changes: ['new truck'], driver, suggestion };
    // Deleted in the app on purpose: never bring it back from the import.
    if (!existing.active) return { row, action: 'skipped-deleted', truckId: existing.id, changes: [], driver, suggestion };

    const desiredDriverId = typeof driver === 'object' ? driver.id : driver === 'none' ? null : undefined; // undefined = leave as is
    const desired: Record<string, unknown> = {
      unitNumber: row.unit, plate: row.plate, year: row.year, make: row.make, model: row.model || null,
      cardHint: row.card ?? null, ownershipType: row.partner ? 'PARTNER' : 'COMPANY', businessPartnerName: row.partner ?? null,
      ...(vin ? { vin } : {}), // never clear a VIN someone entered by hand
      ...(desiredDriverId !== undefined ? { assignedDriverId: desiredDriverId } : {}),
    };
    const changes = Object.entries(desired)
      .filter(([key, value]) => (existing as Record<string, unknown>)[key] !== value)
      .map(([key, value]) => `${key}: ${JSON.stringify((existing as Record<string, unknown>)[key])} → ${JSON.stringify(value)}`);
    if (driver === 'create') changes.push('assignedDriverId: → new driver');
    return { row, action: changes.length ? 'update' : 'unchanged', truckId: existing.id, changes, driver, suggestion };
  });

  console.log(`\n${apply ? 'APPLYING' : 'DRY-RUN (no data changed)'} — ${fleet.length} FMJ trucks`);
  console.table(plans.map((p) => ({
    unit: p.row.unit,
    plate: p.row.plate,
    truck: `${p.row.year} ${p.row.make} ${p.row.model}`.trim(),
    owner: p.row.partner ?? 'Owner',
    vin: VINS[p.row.unit] ?? '(on hold)',
    card: p.row.card ?? '',
    driver: p.row.driver ?? '',
    driverLink: typeof p.driver === 'object' ? `existing: ${p.driver.name}` : p.driver === 'create' ? 'will create' : p.driver === 'unmatched' ? 'NOT LINKED' : '—',
    action: p.action,
  })));

  const details = plans.filter((p) => p.changes.length && p.action === 'update');
  if (details.length) {
    console.log('\nField changes on existing trucks:');
    for (const p of details) console.log(`  ${p.row.unit} ${p.row.plate}: ${p.changes.join('; ')}`);
  }
  const conflicts = plans.filter((p) => p.action === 'conflict');
  if (conflicts.length) {
    console.log('\nCONFLICTS — skipped, fix by hand:');
    for (const p of conflicts) console.log(`  ${p.row.unit}: ${p.conflict}`);
  }
  const deletedSkips = plans.filter((p) => p.action === 'skipped-deleted');
  if (deletedSkips.length) {
    console.log('\nDeleted in the app — left deleted (re-add it from the Fleet screen to restore):');
    for (const p of deletedSkips) console.log(`  ${p.row.unit} ${p.row.plate}`);
  }
  const unmatched = plans.filter((p) => p.driver === 'unmatched' || p.suggestion);
  if (unmatched.length) {
    console.log(`\nDrivers without an exact match${createMissingDrivers ? ' (will be created)' : ' (left unlinked; pass --create-missing-drivers to create them)'}:`);
    for (const p of unmatched) console.log(`  ${p.row.unit} "${p.row.driver}"${p.suggestion ? ` — ${p.suggestion}` : ''}`);
  }
  console.log('\nVINs NOT imported (fix in the Fleet screen or send the original sheet):');
  for (const line of VINS_ON_HOLD) console.log(`  ${line}`);
  console.log('\nValues to confirm with FMJ (imported as written):');
  for (const [unit, note] of Object.entries(DATA_NOTES)) if (note) console.log(`  ${unit}: ${note}`);
  console.log(`\nNew trucks get equipment type ${NEW_TRUCK_EQUIPMENT_CODE} (editable); existing trucks keep theirs and keep their status.`);

  const counts = plans.reduce<Record<string, number>>((acc, p) => ({ ...acc, [p.action]: (acc[p.action] ?? 0) + 1 }), {});
  console.log(`Summary: ${JSON.stringify(counts)}`);

  if (!apply) {
    console.log(`\nNo data changed. To write: npx tsx scripts/import-fmj-fleet.ts --apply --confirm=${companyId}${createMissingDrivers ? ' --create-missing-drivers' : ''}`);
    return;
  }

  await prisma.$transaction(async (tx) => {
    const createdDrivers = new Map<string, string>();
    for (const p of plans) {
      if (p.action === 'conflict' || p.action === 'unchanged' || p.action === 'skipped-deleted') continue;
      let driverId: string | null | undefined;
      if (typeof p.driver === 'object') driverId = p.driver.id;
      else if (p.driver === 'none') driverId = null;
      else if (p.driver === 'create') {
        const key = norm(p.row.driver!);
        driverId = createdDrivers.get(key);
        if (!driverId) {
          driverId = ulid();
          await tx.driver.create({ data: { id: driverId, companyId, fullName: p.row.driver!, status: 'available', active: true, homeTimeZone: company.timeZone } });
          createdDrivers.set(key, driverId);
        }
      } // 'unmatched' → undefined: keep the truck's current default driver

      const data = {
        unitNumber: p.row.unit, plate: p.row.plate, year: p.row.year, make: p.row.make, model: p.row.model || null,
        cardHint: p.row.card ?? null, ownershipType: p.row.partner ? 'PARTNER' : 'COMPANY', businessPartnerName: p.row.partner ?? null,
        ...(VINS[p.row.unit] ? { vin: VINS[p.row.unit] } : {}),
        ...(driverId !== undefined ? { assignedDriverId: driverId } : {}),
      } satisfies Prisma.TruckUncheckedUpdateInput;

      if (p.action === 'update') {
        await tx.truck.update({ where: { id: p.truckId! }, data });
      } else {
        await tx.truck.create({
          data: { id: ulid(), companyId, ...data, equipmentTypeId: equipmentType.id, active: true, status: TruckStatus.AVAILABLE },
        });
      }
    }
  });
  console.log(`\nFMJ fleet import applied to ${company.slug} (${companyId}): ${JSON.stringify(counts)}.`);
}

main()
  .catch((error) => { console.error(`\nImport stopped: ${error instanceof Error ? error.message : error}`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
