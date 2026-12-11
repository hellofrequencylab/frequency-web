#!/usr/bin/env node
// LIVE-3640 (owner 2026-12-11, "The circle page button should say start a circle"): the How to start a Circle guide's
// buttons read "Start a Circle". The host verb is the shared HOST_CTA_LABEL, so the guide follows it; the CTA guard
// approves the label instead of retiring it. Fails on the tree before (the verb was "Host a Circle").
import { readFileSync } from 'node:fs'
const bad = []
const site = readFileSync('lib/site.ts', 'utf8')
if (!/export const HOST_CTA_LABEL = "Start a Circle";/.test(site)) bad.push('the host button verb is not Start a Circle')
const spec = readFileSync('lib/page-editor/templates/how-to-start-a-circle.ts', 'utf8')
if ((spec.match(/HOST_CTA_LABEL/g) || []).length < 5) bad.push('the guide does not use the host verb on its five buttons')
if (/['"`]Host a Circle['"`]/.test(spec)) bad.push('the guide still types Host a Circle')
const test = readFileSync('lib/site.cta.test.ts', 'utf8')
if (/const retired = \[[^\]]*'Start a Circle'/.test(test)) bad.push('the CTA guard still retires Start a Circle')
if (bad.length) { console.error(`LIVE-3640 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3640 ok: the How to start a Circle guide buttons say Start a Circle.')
