// LIVE-3691: the /build library is gated. Consequence measured, from the tree:
//   1. the migration creates the four service-role-only tables and seeds the collab and founder roles;
//   2. every /build page (index aside) calls the gate before it renders, and none is statically cached;
//   3. the invite route resolves a token and records a grant; the rule says staff and holders only;
//   4. /admin/build-access lists who holds what and is reachable from the admin menu.
import { readFileSync, existsSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))
const sql = read('supabase/migrations/20270349300000_build_library.sql')
for (const t of ['build_categories', 'build_items', 'build_roles', 'build_access_grants']) {
  if (!new RegExp(`create table if not exists public\\.${t}`).test(sql)) fail.push(`no table ${t}`)
  if (!new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`).test(sql)) fail.push(`${t} not service-role only`)
}
for (const role of ["('founder'", "('collab'"]) if (!sql.includes(role)) fail.push(`role ${role} not seeded`)
const pages = {
  how: 'app/(brief)/build/how/page.tsx', vision: 'app/(brief)/build/vision/page.tsx',
  governance: 'app/(brief)/build/governance/page.tsx', coo: 'app/(brief)/build/governance/coo/page.tsx',
  lab: 'app/(marketing)/build/lab/page.tsx', facilities: 'app/(marketing)/build/facilities/page.tsx',
}
for (const [slug, p] of Object.entries(pages)) {
  const s = read(p)
  if (!new RegExp(`await buildGate\\('${slug}'`).test(s)) fail.push(`${p} is not gated`)
  if (/force-static|export const revalidate/.test(s)) fail.push(`${p} is statically cached past the gate`)
  if (!sql.includes(`('${slug}', '`)) fail.push(`${slug} has no build_items seed`)
}
const index = read('app/(brief)/build/page.tsx')
if (!/getBuildViewer\(\)/.test(index) || /force-static/.test(index)) fail.push('/build index does not filter by viewer')
const invite = read('app/(brief)/build/i/[token]/page.tsx')
if (!/resolveToken\(/.test(invite) || !/grantAccess\(/.test(invite)) fail.push('invite link does not grant')
const rule = read('lib/build-access/access.ts')
if (!/if \(isStaff\) return new Set/.test(rule) || !/all_access/.test(rule)) fail.push('access rule missing staff or all_access')
const admin = read('app/(main)/admin/build-access/page.tsx')
if (!/readGrants\(\)/.test(admin) || !/requireAdmin\(/.test(admin)) fail.push('admin access page missing')
if (!read('lib/nav/studio.ts').includes("href: '/admin/build-access'")) fail.push('admin menu has no Library access row')
if (fail.length) { console.error('LIVE-3691 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('LIVE-3691 ok')
