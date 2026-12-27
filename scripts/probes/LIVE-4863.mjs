#!/usr/bin/env node
// LIVE-4863 (Daniel 2026-12-27: "be sure every surface represents the changes"). Live check after LIVE-4861:
// /channels/mindless said "0 Chapters" in its header but the Activity pulse in the right rail still said
// CHAPTERS 1, counting Frequency's own home Circle. Pins the consequence: on a Program the pulse shows the
// page's member-led Chapter count, not the shared all-Circles read. Exit 1 while it does not.
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const page = read('app/(main)/channels/[id]/page.tsx')
const rail = read('components/channels/channel-rail.tsx')
const bad = []
if (!/pulseGroupCount=\{isProgramChannel \? groupCount : undefined\}/.test(page)) bad.push('the Program page does not hand its Chapter count to the Activity pulse')
if (!/pulseGroupCount == null \? stats : \{ \.\.\.stats, circleCount: pulseGroupCount \}/.test(rail)) bad.push('the Activity pulse ignores the Program Chapter count')
if (!/memberChapters\.length/.test(page)) bad.push('the Program Chapter count no longer leaves out the home Circle')
if (bad.length) {
  console.log('FAIL LIVE-4863: ' + bad.join('; '))
  process.exit(1)
}
console.log('PASS LIVE-4863: a Program page Activity pulse counts only member-led Chapters')
