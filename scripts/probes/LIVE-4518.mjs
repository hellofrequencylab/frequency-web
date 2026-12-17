#!/usr/bin/env node
// LIVE-4518 (owner 2026-12-16: "Be sure you aren't saying I'm a neighbor for people hundreds of miles away"):
// the founder cold-note footer every personal email ends with must not call Daniel "a local", because the
// founder lane now writes to hosts across Southern California (LA, the Inland Empire, Ventura). It keeps the
// "by hand, not a mailing list" promise, the reply "no thanks" way out and the unsubscribe link.
// Fails on the tree before: the P.S. said "I'm a local reaching out by hand".
import { readFileSync } from 'node:fs'

const bad = []
const src = readFileSync('lib/spaces/drip-personal.ts', 'utf8')
const m = /export function personalOptOutLine[\s\S]*?return `([^`]*)`/.exec(src)
if (!m) bad.push('no personalOptOutLine')
else {
  const line = m[1]
  if (/\ba local\b|\bneighbor\b/i.test(line)) bad.push(`the footer still says where Daniel lives: ${line}`)
  if (!/by hand, not a mailing list/.test(line)) bad.push('the footer lost "by hand, not a mailing list"')
  if (!/reply "no thanks" or unsubscribe here/.test(line)) bad.push('the footer lost the no thanks way out')
}
if (bad.length) {
  console.error(`LIVE-4518 failed:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-4518 ok')
