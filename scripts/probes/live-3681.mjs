#!/usr/bin/env node
// LIVE-3681: a member's codes live on one screen. Entry points render as a section of /codes, the old
// /entry-points route answers a permanent (308) redirect to that section, and no member menu, hub or
// site map row still points at /entry-points.
import { existsSync, readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
const bad = []
const codes = read('app/(main)/codes/page.tsx')
if (!/<EntryPointsSection profileId=\{profileId\} \/>/.test(codes)) bad.push('/codes does not render the Entry points section')
if (!/id="entry-points"/.test(codes) || !/<EntryPointsManager /.test(codes)) bad.push('/codes has no #entry-points section with the manager')
if (existsSync('app/(main)/entry-points/page.tsx')) bad.push('/entry-points still has its own page')
if (!/\{ source: '\/entry-points', destination: '\/codes#entry-points', permanent: true \}/.test(read('next.config.ts'))) bad.push('/entry-points does not 308 to /codes#entry-points')
for (const f of ['lib/nav/registry.ts', 'components/frequency/members/shell/nav.ts', 'components/frequency/members/site-map/site-map-body.tsx']) {
  if (/href: '\/entry-points'/.test(read(f))) bad.push(`${f} still links /entry-points`)
}
if (bad.length) { console.error('LIVE-3681 FAIL:\n  ' + bad.join('\n  ')); process.exit(1) }
console.log('LIVE-3681 ok: entry points are a section of /codes and the old route 308s there')
