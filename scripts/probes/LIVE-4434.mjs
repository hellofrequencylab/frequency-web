#!/usr/bin/env node
// LIVE-4434: a Temple Kit website wears its owner's accent. The owner accent used to set only --color-primary*, which the
// Temple sheets never read (buttons read --mn-solid, the accent family reads --kit-accent), so every Temple site was clay.
import { readFileSync } from 'node:fs'

const fail = (m) => {
  console.error(`LIVE-4434 FAIL: ${m}`)
  process.exit(1)
}
const src = readFileSync('lib/theme/temple-kit.ts', 'utf8')
const fn = src.slice(src.indexOf('export function templeKitAccentVars'), src.indexOf('export const TEMPLE_KIT_TOKENS_CSS'))
for (const v of ['--tk-owner', '--tk-owner-hover', '--tk-owner-bg', '--tk-owner-on'])
  if (!fn.includes(`'${v}':`)) fail(`templeKitAccentVars does not set ${v} for an owner accent`)
const css = src.slice(src.indexOf('export const TEMPLE_KIT_TOKENS_CSS'))
for (const want of ['--kit-accent:var(--tk-owner,', '--mn-solid:var(--tk-owner,', '--mn-solid-hover:var(--tk-owner-hover,', '--mn-on-solid:var(--tk-owner-on,'])
  if (!css.includes(want)) fail(`TEMPLE_KIT_TOKENS_CSS has no "${want}" rule, so the owner's accent never reaches the kit`)
console.log('LIVE-4434 PASS: the owner accent reaches the Temple Kit accent family and its solid button')
