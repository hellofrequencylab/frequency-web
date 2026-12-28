// EMAIL-186 (screen D7b): the Audiences page can make and edit a saved audience: New audience, rules from the
// Space's own lists, a live count read the way a send reads it, and Save as a Space segment, behind its own switch.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const editor = read('components/spaces/email/audience-editor.tsx')
const rules = read('lib/spaces/email-audience-rules.ts')
const ui = read('components/spaces/email/email-audiences.tsx')
const page = read('app/(main)/spaces/[slug]/settings/email/page.tsx')
if (!/New audience/.test(editor) || !/Add a rule/.test(editor) || !/Remove/.test(editor)) bad.push('no New audience editor')
if (!/createSpaceSegment\(spaceId, slug, name, filter\)/.test(editor) || !/updateSpaceSegment\(spaceId, slug, initial\.id, name, filter\)/.test(editor)) bad.push('the editor does not save a Space segment')
if (!/previewSpaceAudience\(spaceId, JSON\.parse\(filterKey\), 'marketing'\)/.test(editor)) bad.push('the count is not the send eligibility read')
if (!/Always left out:/.test(editor)) bad.push('no always left out note on the editor')
if (!/export function rulesToFilter/.test(rules) || !read('lib/spaces/email-audience-rules.test.ts').includes('EMAIL-186')) bad.push('no tested rules core')
if (!/<AudienceEditor/.test(ui) || !/trigger="edit"/.test(ui)) bad.push('Audiences does not show New audience and Edit rules')
if (!/envFlag\('EMAIL_AUDIENCE_EDITOR_ENABLED'\)/.test(page) || !/^EMAIL_AUDIENCE_EDITOR_ENABLED=$/m.test(read('.env.example'))) bad.push('not behind its own switch')
if (bad.length) {
  console.error('EMAIL-186: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-186: Audiences can make and edit a saved audience (D7b)')
