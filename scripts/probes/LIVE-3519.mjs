#!/usr/bin/env node
// LIVE-3519 (owner 2026-12-11, user flow fix 10): on a phone the floating contact button stands down on form pages, and
// the builder and walkthrough heroes stop shifting as they load. Fails on the tree before: the button sat over the
// Where field on Post Your Event, and the aura's % inset moved with the card below it (layout shift 0.24 on
// /walkthrough and 0.12 to 0.21 on /post-your-event, iPhone 13).
import { readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const bad = []
const chat = read('components/chat/support-chat-launcher.tsx')
if (!/const FORM_PAGES = \[[^\]]*'\/post-your-event'/.test(chat) || !/onForm && !open \? ' max-md:hidden'/.test(chat)) bad.push('the contact button still floats over form fields on a phone')
if (!/className="fq-aura" style=\{\{ '--fq-aura-opacity': 0\.18, top: '-8rem' \}/.test(read('components/frequency/site/pages/funnel/frequency-walkthrough.tsx'))) bad.push('the walkthrough aura still moves with the card')
if (!/className="fq-aura" style=\{\{ top: '-8rem' \}\}/.test(read('components/frequency/site/pages/feature-builder/feature-studio.tsx'))) bad.push('the builder aura still moves with the card')
if (bad.length) { console.error(`LIVE-3519 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3519 ok: no floating button over phone forms, and the form heroes hold still.')
