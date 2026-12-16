// LIVE-4200: a public website theme can be sold once as an exclusive licence, and once sold no other Space may wear it.
// Consequence measured, from the tree:
//   1. THE RECORD. public.theme_exclusives exists with held / sold / refunded / expired, one live (held or sold) row per theme
//      enforced by a partial unique index, RLS on, anon and authenticated revoked, and a SECURITY DEFINER read
//      (sold_site_themes) that returns only theme id and Space id. Declared in every table contract file.
//   2. THE RULE. mayWearTheme takes the sold list: a theme sold to another Space is refused, its owner and a Space that
//      already wears it may keep it.
//   3. EVERY SAVE CHECKS. applyMegaTheme, the Identity and branding form and a page's own theme in the website editor all
//      read the sold list and refuse when it cannot be read (fail closed, logged).
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : (fail.push(`missing ${p}`), ''))

const sql = read('supabase/migrations/20270350100000_theme_exclusives.sql')
if (!/create table if not exists public\.theme_exclusives/.test(sql)) fail.push('theme_exclusives table is not created')
if (!/status in \('held', 'sold', 'refunded', 'expired'\)/.test(sql)) fail.push('theme_exclusives does not carry the four states')
if (!/create unique index if not exists theme_exclusives_one_live_idx on public\.theme_exclusives \(theme_id\) where status in \('held', 'sold'\)/.test(sql)) fail.push('nothing stops two live rows for one theme')
if (!/enable row level security/.test(sql)) fail.push('theme_exclusives has no RLS')
if (!/revoke all on table public\.theme_exclusives from public, anon, authenticated/.test(sql)) fail.push('theme_exclusives is not revoked from anon and authenticated')
if (!/function public\.sold_site_themes\(\)[\s\S]*security definer[\s\S]*select e\.theme_id, e\.space_id from public\.theme_exclusives e where e\.status = 'sold'/.test(sql)) fail.push('sold_site_themes is not a narrow SECURITY DEFINER read of sold rows')
if (/[—–]/.test(sql)) fail.push('migration has an em or en dash')

for (const [file, re] of [
  ['scripts/table-grants.txt', /^theme_exclusives\s+internal$/m],
  ['scripts/rls-deny-all.txt', /^theme_exclusives$/m],
  ['scripts/rls-deny-surface.txt', /^theme_exclusives\s+money\s+select,insert,update,delete$/m],
  ['supabase/tests/money_trust_vera_policy_matrix.test.sql', /\('theme_exclusives',\s+'select,insert,update,delete'\)/],
  ['lib/database.types.ts', /theme_exclusives: \{[\s\S]*sold_site_themes: \{/],
]) if (!re.test(read(file))) fail.push(`${file} does not declare theme_exclusives`)

const style = read('lib/theme/site-style.ts')
if (!/export function mayWearTheme\(theme: string, slug: string \| null \| undefined, current\?: string \| null, sold\?: SoldThemes\)/.test(style)) fail.push('mayWearTheme does not take the sold list')
if (!/if \(sold\?\.themes\.has\(theme\)\) return sold\.themes\.get\(theme\) === sold\.spaceId/.test(style)) fail.push('mayWearTheme does not bar a theme sold to another Space')

const reader = read('lib/theme/exclusives.ts')
if (!/rpc\('sold_site_themes'\)/.test(reader)) fail.push('exclusives.ts does not read sold_site_themes')
if (!/console\.error\('\[theme-exclusives\]/.test(reader)) fail.push('a failed sold read is not logged')

for (const [file, re] of [
  ['lib/theme/apply-mega-theme.ts', /soldThemesFor\(spaceId\)[\s\S]{0,80}if \(!sold\) return \{ ok: false, error: 'Could not check that theme\. Try again\.' \}[\s\S]{0,300}mayWearTheme\(.*, sold\)\)/],
  ['lib/spaces/profile-settings.ts', /soldThemesFor\(space\.id\)[\s\S]{0,80}if \(!sold\) return fail\('Could not check that theme\. Try again\.'\)[\s\S]{0,300}mayWearTheme\(.*, sold\)\)/],
  ['lib/sites/editor/actions.ts', /soldThemesFor\(auth\.space\.id\)[\s\S]{0,80}if \(!sold\) return \{ ok: false, error: 'Could not check that theme\. Try again\.' \}[\s\S]{0,200}, sold\)\)\)/],
]) if (!re.test(read(file))) fail.push(`${file} saves a theme without checking the sold list`)

if (fail.length) {
  console.error(`LIVE-4200 FAIL\n  - ${fail.join('\n  - ')}`)
  process.exit(1)
}
console.log('LIVE-4200 PASS: theme_exclusives records holds and sales, one live row per theme, and every theme save refuses a theme sold to another Space')
