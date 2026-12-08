#!/usr/bin/env node
// LIVE-3218 (owner card 2026-12-08, "Walkthrough first everywhere"): every December sale and booked call came through
// a person, so the free 15-minute walkthrough is the main button for hosts. The builder closer's button goes to the
// walkthrough with Founding Year pricing and the free path as text links under it, and /pricing's hero and closer
// lead with the walkthrough. Fails on the tree before: both led with a pricing or seat button.
import { readFileSync } from 'node:fs'
const bad = []
const step = readFileSync('components/frequency/site/pages/feature-builder/paid-step.tsx', 'utf8')
if (!/<Link className="fq-iri-btn cs-go" href=\{CREATOR_CALL_PATH\}>\s*\{CREATOR_CALL_LABEL\}/.test(step)) bad.push('the builder closer button is not the walkthrough')
if (!/<p className="cs-close-fine">\s*<Link href="\/pricing">\{PAID_STEP_CTA\}<\/Link>/.test(step)) bad.push('Founding Year pricing is not a text link under the button')
const page = readFileSync('components/frequency/site/pages/pricing/frequency-pricing.tsx', 'utf8')
const ctas = page.slice(page.indexOf('<div className="ctas">'), page.indexOf('<div className="ctas">') + 900)
if (!/^<div className="ctas">[\s\S]*?<a className="btn fq-iri-btn" href=\{CREATOR_CALL_URL\}>/.test(ctas) || /fq-iri-btn" href=\{claimMonth\}/.test(ctas)) bad.push('the /pricing hero does not lead with the walkthrough')
if (!/primary=\{\{ href: CREATOR_CALL_URL, label: `\$\{CREATOR_CALL_LABEL\} →` \}\}/.test(page)) bad.push('the /pricing closer does not lead with the walkthrough')
if (bad.length) { console.error(`LIVE-3218 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3218 ok: the free walkthrough is the main host button on the builder closers and /pricing.')
