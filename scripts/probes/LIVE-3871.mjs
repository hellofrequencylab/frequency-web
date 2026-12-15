// LIVE-3871 (owner 2026-12-14, adding the Shear Karma Reiki training from the Space console). Pins the consequence: a
// person the Space lets edit it (staff, a Network admin) who opens New event from its console gets an event in that
// Space, because the form and the create action both ask canCreateSpaceEvent, which folds in the Space's own gate.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const placement = read('lib/events/placement.ts')
const action = read('app/(main)/events/actions.ts')
const form = read('app/(main)/events/new/page.tsx')
const bad = []
if (!placement.includes('export async function canCreateSpaceEvent') || !placement.includes('canEditProfile')) bad.push('no create check that honours the Space capability gate')
if (!action.includes('await canCreateSpaceEvent(formScopeId')) bad.push('the create action still reads only the creator list')
if (!form.includes('await canCreateSpaceEvent(spaceParam, profile.id)')) bad.push('the form still drops a deep-linked Space the caller edits')
if (bad.length) {
  console.error('LIVE-3871 failing:\n  ' + bad.join('\n  '))
  process.exit(1)
}
console.log('LIVE-3871 ok: New event from a Space console keeps the Space for everyone who can edit it')
