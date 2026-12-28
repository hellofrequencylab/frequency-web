// SEC-080: a Site Admin follows the saved Roles grid on every role key (owner 2026-12-28, ADR-2050).
// Fails when the gate or its tests are missing, or when a role action still lets a Site Admin past
// the grid with the old isJanitor shortcut.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SEC-080: ${m}`); process.exit(1) }
if (!existsSync('lib/admin/roles-gate.test.ts')) fail('lib/admin/roles-gate.test.ts is missing')
const actions = readFileSync('app/(main)/admin/actions.ts', 'utf8')
for (const fn of ['assignRole', 'assignWebRole']) {
  const start = actions.indexOf(`export async function ${fn}(`)
  if (start < 0) fail(`${fn} not found`)
  const body = actions.slice(start, actions.indexOf('\nexport ', start + 10))
  if (!body.includes('callerMayWriteRoles(')) fail(`${fn} does not check the Roles grid`)
  if (/isJanitor\(caller\.webRole\)\s*\|\|/.test(body)) fail(`${fn} still treats a Site Admin as unconditional`)
}
const roles = readFileSync('app/(main)/admin/roles/actions.ts', 'utf8')
for (const fn of ['setAreaPermission', 'setStaffRole', 'addStaffMember', 'setCapabilityPermission']) {
  const start = roles.indexOf(`export async function ${fn}(`)
  if (start < 0) fail(`${fn} not found`)
  const body = roles.slice(start, roles.indexOf('\nexport ', start + 10) >>> 0)
  if (!body.includes('callerMayWriteRoles(')) fail(`${fn} does not check the Roles grid`)
}
if (!/parsed\.role === 'admin' && !isJanitorOnly/.test(roles)) fail('a Site Admin can still change the Admin row it follows')
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/admin/roles-gate.test.ts', '-t', 'SEC-080'], { stdio: 'inherit' })
} catch { fail('the Roles grid gate tests fail') }
console.log('SEC-080: Site Admins follow the Roles grid; the Janitor and a team Owner keep the top keys')
