// LIVE-3054: the Email Studio send rail opens on the audience the draft was saved with. Before, the compose popup
// never passed the stored segment, so a draft saved for the personal list (495) opened on "All members" (83) and
// Send now would have gone to the members (owner 2026-12-03 20:54Z, "WTF is this ?").
import { readFileSync } from 'node:fs'
const popup = readFileSync('components/admin/crm/marketing-compose-popup.tsx', 'utf8')
const actions = readFileSync('app/(main)/admin/email-studio/actions.ts', 'utf8')
const bad = []
if (!/<SendPanel[\s\S]{0,200}segment=\{loaded\.segment\}/.test(popup)) bad.push('the compose popup does not pass the saved audience to the send rail')
if (!/segment: data\.segment/.test(actions)) bad.push('loadEmailCampaign does not return the saved audience')
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('ok: the send rail opens on the saved audience')
