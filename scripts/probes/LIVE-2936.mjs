// LIVE-2936: an operator can open any step of a Space drip sequence and edit it (subject, body, wait,
// reply in thread), and every step's {{first_name}} / {{personal_line}} / {{event_name}} / {{claim_link}} /
// {{call_link}} is filled per contact at send time, in marketing AND personal mode.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const merge = read('lib/spaces/drip-merge.ts')
const runner = read('lib/spaces/drip-runner.ts')
const impl = read('lib/spaces/automation.ts')
const actions = read('lib/spaces/automation-actions.ts')
const panel = read('components/spaces/automation/sequences-panel.tsx')
const fails = []
const need = (ok, msg) => { if (!ok) fails.push(msg) }

need(/export async function updateSequenceStep\(/.test(impl), 'no updateSequenceStep implementation')
const upd = impl.slice(impl.indexOf('export async function updateSequenceStep('), impl.indexOf('export async function deleteSequenceStep('))
need(upd.includes('requireSpaceEditor(spaceId)') && upd.includes('validateStep('), 'step edit does not take the add-step gate and validation')
need(/\.eq\('id', stepId\)\.eq\('space_id', spaceId\)/.test(upd), 'step edit does not bind id AND space_id')
need(/export async function updateSequenceStep\(/.test(actions), 'no updateSequenceStep server action')
need(/updateSequenceStep\(spaceId, slug, id,/.test(panel) && panel.includes('Save step'), 'the panel has no step edit form')
need(panel.includes('DRIP_MERGE_FIELDS'), 'the panel shows no merge-field hint')

for (const f of ['first_name', 'personal_line', 'event_name', 'claim_link', 'call_link']) {
  need(merge.includes(`'${f}'`), `drip-merge does not know {{${f}}}`)
}
need(/FIRST_NAME_FALLBACK = 'there'/.test(merge), 'first_name does not fall back to "there"')
need(/html: renderCampaignHtml\(fillDripMergeFields\(step\.body, merge\)/.test(runner), 'marketing sends do not fill merge fields')
need(/personalEmailBody\(fillDripMergeFields\(step\.body, merge\), unsubscribeUrl\)/.test(runner), 'personal sends do not fill merge fields')
need(/callLink: CREATOR_CALL_URL/.test(runner), '{{call_link}} is not the walkthrough booking link')
need(/seqMode\.mode === 'personal' && !seqMode\.enabled/.test(runner), 'a personal sequence that is turned off still sends to people already in it')

if (fails.length) { console.error('LIVE-2936 FAIL:\n- ' + fails.join('\n- ')); process.exit(1) }
console.log('LIVE-2936 ok: drip steps are editable in place and merge fields fill per contact in both modes.')
