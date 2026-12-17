#!/usr/bin/env node
// EMAIL-125 (owner 2026-12-16, "do something like this for businesses and events", and the decision card on
// 2026-12-17; the 50/50 test became card for everyone with an event the same night). An organizer we made a PRIVATE claim draft for gets a founder note that
// says it is private, theirs to publish and goes away by itself; every first note shows a picture of the draft
// (/events/claim/<token>/card) inline, linked to the same claim link. Two touches only.
// Fails on the tree before: no private preview sequence, no card route, and outreach Gmail was text only.
import { readFileSync, existsSync } from 'node:fs'

const bad = []
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : (bad.push(`missing ${f}`), ''))
const need = (cond, msg) => { if (!cond) bad.push(msg) }

const copy = read('lib/crm/founder-outreach-copy.ts')
need(/private_preview: \{/.test(copy), 'no private_preview founder sequence')
need(/if \(deal\.privateDraft\) return 'private_preview'/.test(copy), 'a private draft Deal is not routed to the private preview note')
const seq = copy.slice(copy.indexOf('private_preview: {'), copy.indexOf('come_host: {'))
need((seq.match(/day: \d+/g) ?? []).length === 2, 'the private preview sequence is not two touches')
need(/Only you can see it/.test(seq) && /unless you press Publish/.test(seq) && /deletes itself/.test(seq), 'the note does not say it is private, theirs to publish and self-deleting')
need(!/\bput your\b|\blisted\b/i.test(seq), 'the note says we put or listed their event')

const core = read('lib/crm/deal-enroll-core.ts')
need(/if \(f\.event\.privateDraft\) ctx\.preview_variant = 'card'/.test(core), 'a private preview first note does not carry the card')

const route = read('app/events/claim/[token]/card/route.ts')
need(/isLivePrivateDraft/.test(route), 'the card route draws something other than a live private draft')
need(/noindex/.test(route), 'the card route is indexable')
need(existsSync('lib/og/preview-card.tsx'), 'no preview card renderer')

const runner = read('lib/spaces/drip-runner.ts')
need(/wantsPreviewCard\(ctx, step\)/.test(runner) && /bodyHtml,/.test(runner), 'the runner never sends the card arm its picture')

const gmail = read('lib/comms/outreach-gmail-core.ts')
need(/multipart\/alternative/.test(gmail), 'outreach Gmail cannot carry an HTML twin')
need(/Content-Type: text\/plain; charset="UTF-8"/.test(gmail), 'outreach Gmail lost its plain text default')

for (const t of ['lib/spaces/preview-email.test.ts', 'lib/crm/deal-enroll-core.test.ts', 'lib/comms/outreach-gmail-core.test.ts']) need(existsSync(t), `no ${t}`)

if (bad.length) { console.error('EMAIL-125 failing:\n- ' + bad.join('\n- ')); process.exit(1) }
console.log('EMAIL-125 ok')
