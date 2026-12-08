#!/usr/bin/env node
// LIVE-3238 (funnel audit 2026-12-08): staff see a weekly funnel scorecard on the root Space's Automation
// page: each funnel step for the last 7 days beside the 7 before, and where new people came from. On prod
// that day nothing showed whether a funnel moved; paid search had brought no sign-up for 15 days unnoticed.
// Fails on the tree before: no scorecard builder, loader or panel.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const pure = read('lib/funnels/scorecard.ts')
const lib = read('lib/spaces/automation.ts')
const body = read('app/(main)/spaces/[slug]/settings/automation/automation-body.tsx')
const panel = read('components/spaces/automation/funnel-scorecard.tsx')
if (!/export function buildFunnelScorecard\(/.test(pure)) bad.push('no pure scorecard builder')
if (/supabase|createAdminClient/.test(pure)) bad.push('the builder must stay pure (no database client)')
for (const k of ['started', 'joined', 'member_rsvps', 'guest_rsvps', 'this_week_sent', 'walkthroughs_picked', 'walkthroughs_confirmed', 'events_claimed']) {
  if (!pure.includes(`step('${k}'`)) bad.push(`the card has no ${k} step`)
}
if (!existsSync('lib/funnels/scorecard.test.ts')) bad.push('the builder has no test')
if (!/export async function loadFunnelScorecard\(/.test(lib)) bad.push('no scorecard loader')
const loader = lib.slice(lib.indexOf('export async function loadFunnelScorecard('))
if (/select\('[^']*\bemail\b/.test(loader)) bad.push('the loader reads an address (counts only)')
if (!/showPlatformFlows \? await loadFunnelScorecard\(\)/.test(body)) bad.push('the card is not behind the staff-on-root gate')
if (!/<FunnelScorecard card=\{funnelScorecard\} \/>/.test(body)) bad.push('the Automation page does not render the card')
for (const col of ['Last 7 days', '7 days before', 'Change']) if (!panel.includes(`>${col}</th>`)) bad.push(`the card has no ${col} column`)
if (/'use server'|'use client'|createAdminClient|#[0-9a-fA-F]{6}\b/.test(panel)) bad.push('the panel must be a read-only Server Component with no hardcoded hex')
if (bad.length) { console.error(`LIVE-3238 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3238 ok: staff see the weekly funnel scorecard above the flows list.')
