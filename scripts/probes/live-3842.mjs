// LIVE-3842: Admin gets the same admin settings as the Janitor (owner 2026-12-14: "Janitor and Admin should have
// effectively the same admin settings"). Consequence measured, from the tree:
//   1. every Janitor gate (isJanitor, requireAdmin('janitor'), authorizeAction 'janitor') admits web_role admin;
//   2. the rail matrix offers Manage Spaces and the Financial Dashboard to Admin, and staff Admin writes finance;
//   3. the keys that stay with the Janitor alone do: granting / changing the Owner role, the Owner row of the
//      permission grid, the staff two-step switch, and acting on (or as) a Janitor's own account.
import { readFileSync } from 'node:fs'

const fail = []
const read = (p) => readFileSync(p, 'utf8')
const roles = read('lib/core/roles.ts')
if (!/export function isJanitor\([^)]*\)[^{]*\{\s*return webRole === 'janitor' \|\| webRole === 'admin'/.test(roles)) fail.push('isJanitor still refuses Admin')
if (!/export function isJanitorOnly\([^)]*\)[^{]*\{\s*return webRole === 'janitor'\s*\}/.test(roles)) fail.push('no strict isJanitorOnly for the kept keys')
if (!/if \(min === 'janitor'\) return isJanitor\(webRole\)/.test(read('lib/admin/guard.ts'))) fail.push("requireAdmin('janitor') does not read isJanitor")
const matrix = read('lib/core/access-matrix.ts')
if (!/platformSpaces: \{ admin: 'full', janitor: 'full' \}/.test(matrix)) fail.push('rail hides Manage Spaces from Admin')
if (!/financialDashboard: \{ admin: 'full', janitor: 'full' \}/.test(matrix)) fail.push('rail hides financials from Admin')
if (!/admin: \{[^}]*finance: 'write'/.test(read('lib/core/staff-roles.ts'))) fail.push('staff Admin only reads finance')
const staff = read('app/(main)/admin/roles/actions.ts')
if ((staff.match(/await topRoleRefusal\(/g) ?? []).length < 2) fail.push('an Admin could grant or remove the Owner role')
if (!/parsed\.role === 'owner' && !isJanitorOnly\(caller\.webRole\)/.test(staff)) fail.push("an Admin could edit the Owner row of the grid")
if (!/await requireJanitorOnly\(\)/.test(read('app/(main)/admin/roles/security-actions.ts'))) fail.push('an Admin could turn staff two-step codes off')
if ((read('app/(main)/admin/actions.ts').match(/await refuseJanitorTarget\(caller\.webRole, profileId\)/g) ?? []).length < 3) fail.push("an Admin could edit, deactivate or delete the Janitor's account")
if (!/=== 'janitor' && !isJanitorOnly\(janitor\.webRole\)/.test(read('app/(main)/impersonate-actions.ts'))) fail.push('an Admin could act as the Janitor')
if (fail.length) {
  console.error(`LIVE-3842: ${fail.join('; ')}`)
  process.exit(1)
}
console.log('ok: Admin has the Janitor settings, and the top-role keys stay with the Janitor')
