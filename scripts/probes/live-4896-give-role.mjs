// LIVE-4896: the Theme Kit feature map's Give role (Donations) exists as an any-theme role block. Fails when the role
// contract, its registration, its renderer, its stylesheet chunk or its site link to the Give page is missing, so the
// last feature row with no role cannot quietly lose its block again.
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const json = read('lib/blocks/roles/give.role.json')
let role = null
try { role = json ? JSON.parse(json) : null } catch { bad.push('give.role.json does not parse') }
if (!role) bad.push('there is no Give role contract (lib/blocks/roles/give.role.json)')
else {
  if (role.type !== 'RoleGive') bad.push('the Give role is not the RoleGive block')
  if (Object.keys(role.variants ?? {}).length < 2) bad.push('the Give role has fewer than two layouts')
  if (role.sample?.sample !== true) bad.push('the Give role sample is not flagged as sample')
}
const registry = read('lib/blocks/roles/roles.ts')
if (!/give: give as RoleDefinition/.test(registry)) bad.push('the role registry does not hold Give')
const blocks = read('components/page-editor/blocks/roles.tsx')
if (!/\[ROLES\.give\.type\]: role\('give'/.test(blocks)) bad.push('the page editor does not register the Give block')
if (!/function GiveBlock\(/.test(blocks)) bad.push('there is no Give renderer')
if (!/links\.giveHref/.test(blocks)) bad.push('the Give block does not open the website Give page')
if (!/give: GIVE \}/.test(read('components/sites/role-blocks-css.ts'))) bad.push('the role sheet has no Give chunk')
const map = read('lib/sites/site-link-map.ts')
if (!/giveHref,/.test(map)) bad.push('the site link map carries no Give page')
if (!/\/\^\\\/give/.test(read('lib/sites/house-theme.ts'))) bad.push('a /give link does not stay on the site')
if (!/'shop', 'give'/.test(read('lib/builder/add.ts'))) bad.push('the builder never offers the Give section')

if (bad.length) {
  console.error('LIVE-4896 FAIL:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log('LIVE-4896 ok: the Give role is a registered any-theme block that opens the website Give page')
