/** Regenerates ../docs/role-permissions.md from the code so the doc can't drift. Run from backend/: node scripts/gen-role-matrix.ts */
import { writeFileSync } from 'node:fs';
import { DEFAULT_ROLE_PERMISSIONS, PERMISSIONS, ROLES } from '../src/domain/rbac/permissions.ts';

const head = `# Role Permissions (generated)\n\nGenerated from \`backend/src/domain/rbac/permissions.ts\` by \`cd backend && node scripts/gen-role-matrix.ts\`. These are **provisional defaults** (D-07): the grants are seeded into \`role_permissions\` and editable by users with \`roles.manage\`. The API enforces them on every route. \`*.own\` permissions also require that the resource belongs to the caller's driver profile (object-level check).\n\n`;
const rows = PERMISSIONS.map((p) => `| \`${p}\` | ${ROLES.map((r) => (DEFAULT_ROLE_PERMISSIONS[r].includes(p) ? '✓' : '')).join(' | ')} |`);
const md = head + `| Permission | ${ROLES.join(' | ')} |\n|---|${ROLES.map(() => ':-:').join('|')}|\n${rows.join('\n')}\n`;
writeFileSync(new URL('../../docs/role-permissions.md', import.meta.url), md);
console.log(`wrote ${PERMISSIONS.length} permissions × ${ROLES.length} roles`);
