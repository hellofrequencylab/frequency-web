#!/usr/bin/env node
// LIVE-3431 (owner 2026-12-10: "Make sure all funnels and sales paths work. Fix any missed connections.").
// Consequence: a signed-out visitor on a members-only page (an owner opening a console link from a receipt
// or a booking request, or the visitor feed's Marketplace button) reaches sign-in with `next`, never a bare
// bounce to the home page, and the owner console (/spaces/<slug>/manage) is not treated as a public tab.
import { readFileSync } from 'node:fs'

const src = readFileSync('app/(main)/layout.tsx', 'utf8')
const bad = []
const tail = src.slice(src.indexOf('const twin = await resolvePublicTwin(currentPath)'))
// The asked page carries its query (LIVE-4811), so `?tab=bookings` opens on the right tab after sign-in.
if (!/const asked = currentPath \? currentPath \+ [^\n]*'x-search'[^\n]*\n\s*redirect\(asked \? `\/sign-in\?next=\$\{encodeURIComponent\(asked\)\}`/.test(tail.slice(0, 1200)))
  bad.push('the signed-out fallback does not send the visitor to /sign-in?next=<page>')
if (/if \(twin\) redirect\(twin\)\s*\n\s*redirect\('\/'\)/.test(src)) bad.push('the signed-out fallback still bounces to the home page')
if (!/tab === 'manage'/.test(src)) bad.push('/spaces/<slug>/manage still counts as a public Space tab (renders a 404 signed out)')
if (bad.length) {
  console.error(`LIVE-3431 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3431 ok: members-only pages send a signed-out visitor to sign in, then on to the page')
