// LIVE-954, re-pointed 2026-12-26 (ADR-2041: Network member Spaces are Locations). A Network's Network
// tab names its member Spaces Locations, a Collective's says Member Spaces, and the heading is not hard-typed.
import fs from 'node:fs'
const s = fs.readFileSync('app/(main)/spaces/[slug]/network/page.tsx', 'utf8')
const bad = []
if (!/isNetworkPlan\(parent\.plan\) \? \{ plural: 'Locations'/.test(s)) bad.push('a Network no longer says Locations')
if (!/plural: 'Member Spaces'/.test(s)) bad.push('a Collective no longer says Member Spaces')
if (/title="Member Spaces"/.test(s)) bad.push('the heading is hard-typed')
if (bad.length) { console.error('LIVE-954: ' + bad.join('; ')); process.exit(1) }
console.log('✓ LIVE-954')
