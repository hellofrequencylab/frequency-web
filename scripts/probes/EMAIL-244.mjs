// EMAIL-244: Message Member on a contact's card (People and Messages > Contacts) opens the Email app's writer in a
// popup over the contacts, the same writer the Email app draws: blocks, Style controls, checks and Review and send.
// Daniel 2026-12-29: "I still want the popup here, just make it look right." Before, the button left Contacts for
// the Email app's write page, and the old popup had been deleted with the old composer.
// Run: node --experimental-strip-types --no-warnings --import ./scripts/probe-ts.mjs scripts/probes/EMAIL-244.mjs
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const bad = []

// 1. The card's Message Member opens the popup when the page has one, the write page otherwise.
const pane = read('components/people/member-viewer/crm-member-detail.tsx')
if (!pane.includes('useEmailWriterPopup()') || !/if \(!popup\?\.open\(href\)\) router\.push\(href\)/.test(pane)) bad.push('Message Member does not open the popup')
if ((pane.match(/return openWriter\(res\.data\.href\)/g) ?? []).length < 2) bad.push('one of the two Message Member doors still leaves the page')

// 2. Contacts (and the CRM roster) carry the popup, outside the per-person card so a held send survives a new pick.
for (const f of ['components/frequency/admin/pages/contacts/contacts-workspace.tsx', 'components/people/member-viewer/member-viewer.tsx']) {
  if (!read(f).includes('<EmailWriterPopupHost>')) bad.push(`${f} has no email popup`)
}

// 3. The popup IS the writer: the same screen, the same send queue, read the way the write page reads it.
const popup = read('components/frequency/email/writer-popup.tsx')
for (const s of ['<EmailEditorScreen', '<EmailSendQueue>', '<WriterHostProvider value={host}>', 'openEmailWriterPopup(draft.slug, draft.id)', "import '@/app/themes/active/kit-email'", 'data-kit="email"', 'createPortal(']) {
  if (!popup.includes(s)) bad.push(`the popup lacks ${s}`)
}
const host = read('components/frequency/email/writer-popup-host.tsx')
if (!/dynamic\(\(\) => import\('\.\/writer-popup'\)/.test(host)) bad.push('the writer is not loaded only when the popup opens')
const act = read('lib/spaces/email-writer-popup-actions.ts')
if (!act.startsWith("'use server'") || !act.includes('await resolveEmailApp(slug)') || !act.includes('if (app.locked)') || !act.includes('if (app.readOnly)') || !act.includes('loadEmailWriterProps(app, id)')) bad.push('the popup read is not gated like the Email app')
const props = read('lib/spaces/email-writer-props.ts')
if (!props.includes('loadEmailForEditor(space.id, id)') || !props.includes('loadPlatformReview(space.id, email.id)') || !props.includes('emailEditorPaint(brand)')) bad.push('the popup read differs from the write page')

// 4. Inside the popup, Back closes it and a held send stays on Contacts instead of jumping to Emails.
const editor = read('components/frequency/email/editor.tsx')
if ((editor.match(/host \? <button className="ib( t)?" type="button" aria-label="Close" onClick=\{host\.close\}>/g) ?? []).length < 2) bad.push('Back in the popup still leaves for Emails')
const review = read('components/frequency/email/review.tsx')
if (!review.includes("const leave = () => (host ? host.close() : router.push(emailTabHref(slug, 'emails')))") || (review.match(/\n\s+leave\(\)\n/g) ?? []).length < 2) bad.push('a send from the popup still jumps to Emails')

// 5. It looks like the Email app: a dimmed sheet on a computer, the whole screen on a phone, no core theme edits.
const css = read('app/themes/frequency/email-pages.css')
if (!css.includes('[data-kit="email"] .em-pop{position:fixed;inset:0') || !css.includes('.em-pop>.em.app.em-popapp{border-radius:0')) bad.push('the popup has no sheet look')

// 6. The help says so.
if (!/popup/i.test(read('content/help/spaces/email-campaigns.md').match(/Message Member[\s\S]{0,600}/)?.[0] ?? '')) bad.push('help does not say Message Member opens a popup')

if (bad.length) {
  console.error(`EMAIL-244: ${bad.length} problem(s)\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-244: Message Member opens the Email writer in a popup over Contacts')
