// LIVE-3907 probe: Projects has a row of named views (starters, your own, the team's shared ones), and
// the open view can be saved under a name, shared with the team or removed by its maker.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3907: ${m}`); process.exit(1) }
for (const f of ['lib/work-views/saved-views.ts', 'lib/work-views/saved-views-store.ts', 'lib/work-views/saved-view-actions.ts', 'components/work-views/saved-views.tsx']) {
  if (!existsSync(f)) fail(`${f} is missing`)
}
const core = readFileSync('lib/work-views/saved-views.ts', 'utf8')
if (!/export function cleanViewQuery\(/.test(core) || !/\^\[\\w-\]\{1,64\}\$/.test(core)) fail('a stored view is not cleaned to short plain address words')
if (/VIEW_KEYS = \[[^\]]*'(plan|deal)'/.test(core)) fail('a saved view carries an open project')
const store = readFileSync('lib/work-views/saved-views-store.ts', 'utf8')
if (!/from '@\/lib\/supabase\/server'/.test(store) || /createAdminClient/.test(store)) fail('saved views are not read and written on the caller\'s own session')
const actions = readFileSync('lib/work-views/saved-view-actions.ts', 'utf8')
for (const fn of ['listWorkViews', 'saveWorkView', 'shareWorkView', 'removeWorkView']) {
  if (!new RegExp(`export async function ${fn}\\(`).test(actions)) fail(`${fn} is missing`)
}
if (!/caps\.canEditProfile \|\| !spaceFunctionAccess\(space, 'events', caps\.role\)/.test(actions)) fail('the saved view doors skip the team gate')
const place = readFileSync('app/(main)/spaces/[slug]/settings/plans/plans-place.tsx', 'utf8')
if (!/<SavedViews slug=\{slug\} screen="projects"/.test(place)) fail('Projects does not draw the views row')
console.log('LIVE-3907: Projects keeps named views')
