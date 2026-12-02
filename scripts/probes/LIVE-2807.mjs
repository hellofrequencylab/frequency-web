#!/usr/bin/env node
// LIVE-2807: /themes is stripped down for hosts (owner 2026-12-02): the hero lede names who the kits are for, and the
// closing band is one paid step, Founding Year pricing at /pricing, with the free start as a quiet text link. Fails
// while the closer is the free-first "Start with your Spotlight" band or the page types a price.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const view = readFileSync('components/frequency/site/pages/themes/kit-showcase/kit-showcase-view.tsx', 'utf8')
const page = readFileSync('components/frequency/site/pages/themes/frequency-themes.tsx', 'utf8')
assert.ok(/Teachers, healers and hosts in North County: one look for your website, Spotlight and emails\./.test(view), '/themes does not say who it is for')
assert.ok(/<Link href=\{links\.plans\} className="fq-iri-btn"[^>]*>See Founding Year pricing<\/Link>/.test(view), '/themes does not end on Founding Year pricing')
assert.ok(/>Or start free<\/Link>/.test(view), '/themes has no quiet free link')
assert.ok(!/Start with your Spotlight\.|>See every plan</.test(view), '/themes keeps the free-first closer')
assert.ok(/plans: '\/pricing'/.test(page), 'the plans link does not go to /pricing')
assert.ok(!/\$\d/.test(view.replace(/\$\{[^}]*\}/g, '')), '/themes types a price')
console.log('LIVE-2807: /themes names its reader and ends on Founding Year pricing')
