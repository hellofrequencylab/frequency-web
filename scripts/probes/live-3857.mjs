// LIVE-3857: the team onboarding page is one row per teammate with one state and one action (owner 2026-12-14,
// "This is super confusing"). Consequence measured, from the tree:
//   1. no repeated track list and no "Opened by their role" under every tick;
//   2. a teammate not set up gets one "Set up" button that saves the layers their role already opens;
//   3. a teammate set up gets one copy button for their onboarding link;
//   4. changing layers or the buddy sits behind a closed "Change tracks or buddy" disclosure.
import { readFileSync } from 'node:fs'

const fail = []
const page = readFileSync('app/(main)/admin/team/onboarding/page.tsx', 'utf8')
const code = page.split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n')
if (/Opened by their role/.test(code) || /Tracks now/.test(code)) fail.push('the page still repeats the track list or the role hint under every tick')
if (!/Set up onboarding/.test(code) || !/p\.layers\.filter\(\(l\) => l\.on\)\.map\([^\n]*type="hidden" name="layer"/.test(code)) fail.push('no one-tap Set up that saves the role layers')
if (!/<CopyInvite text=\{live\} label="Copy onboarding link" button \/>/.test(code)) fail.push('no single copy button for the link')
if (!/<details[\s\S]*Change tracks or buddy/.test(code)) fail.push('layer ticks are not tucked behind Change tracks or buddy')

if (fail.length) {
  console.error(`LIVE-3857 FAIL\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log('ok: one row per teammate, one state, one action; layers behind a disclosure')
