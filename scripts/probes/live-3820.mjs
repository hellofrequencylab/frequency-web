// LIVE-3820: making someone an admin from Roles & permissions must actually make them an admin (owner 2026-12-14:
// "I just tried to make emily an admin and it didn't work"). Consequence measured, from the tree:
//   1. no community role picker offers the retired 'admin'/'janitor' rungs, and assignRole refuses them with the way
//      to Staff roles (they saved a label that opened nothing);
//   2. a staff Admin grant (set or add by handle) also sets web_role 'admin', and both are audit-logged;
//   3. a test pins the grantable list.
import { readFileSync } from 'node:fs'

const fail = []
const read = (p) => readFileSync(p, 'utf8')
const roles = read('lib/core/roles.ts')
const assign = read('app/(main)/admin/actions.ts')
const rm = read('app/(main)/admin/roles/role-manager.tsx')
const mm = read('app/(main)/admin/member-manager.tsx')
const staff = read('app/(main)/admin/roles/actions.ts')
if (!/GRANTABLE_COMMUNITY_ROLES[^=]*=\s*\[\s*'member',\s*'crew',\s*'host',\s*'guide',\s*'mentor',\s*\]/.test(roles)) fail.push('no grantable list that stops at mentor')
if (!/isGrantableCommunityRole\(role\)\)\s*\{\s*throw new Error\(STAFF_ROLE_HINT\)/.test(assign)) fail.push('assignRole still grants admin on the community ladder')
if (/ROLE_HIERARCHY\.map/.test(rm)) fail.push('Roles page picker still lists every rung')
if (/'mentor', 'admin', 'janitor'\]/.test(mm)) fail.push('member manager still offers admin')
if ((staff.match(/await syncSiteAdminWebRole\(/g) ?? []).length < 2) fail.push('staff Admin grant does not set web_role')
if ((staff.match(/action: 'staff_role\.set'/g) ?? []).length < 2) fail.push('staff role changes are not audit-logged')
if (!read('lib/core/grantable-roles.test.ts').includes('never offers admin or janitor')) fail.push('no test pins it')
if (fail.length) {
  console.error(`LIVE-3820: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: admin is granted as a staff role and the dead community option is gone')
