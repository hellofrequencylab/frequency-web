#!/usr/bin/env node
// LIVE-3292 (owner 2026-12-09 on the Start a Circle popup: "super generic ... too complex and poorly
// styled"). Pins the consequence: the first screen is one choice (Starter ideas as photo tiles, then
// two own-idea doors), it is not counted as a step, and the upload box sits with the brief it feeds.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
const bad = []
const wiz = code(r('components/circles/builder/circle-wizard.tsx'))
const choose = wiz.slice(wiz.indexOf("mode === 'choose'"), wiz.indexOf("mode === 'questions'"))
if (!choose.includes('<TemplateCover') || !choose.includes('href={`/circles/starter/${t.slug}`}')) bad.push('the first screen does not show Starter ideas as photo tiles that open their page')
if (!choose.includes('hideProgress')) bad.push('the first screen still counts itself as a step')
if (/SparkDropzone|SparkDoors/.test(choose)) bad.push('the first screen still carries the upload box or the generic doors')
if (/Four ways in|blueprint|Remix\b/.test(wiz)) bad.push('the wizard still uses the old menu words')
if (!/TOTAL_STEPS = 2\b/.test(wiz)) bad.push('the own-idea path is not two steps')
if (!wiz.slice(wiz.indexOf("mode === 'questions'")).includes('<SparkDropzone')) bad.push('the upload box is gone from the brief')
if (!/hideProgress \&\& <WizardProgress|!hideProgress && <WizardProgress/.test(r('components/studio/spark/spark-shell.tsx'))) bad.push('the shell cannot hide the progress bar')
if (!/starters=\{starters\}/.test(r('app/(main)/circles/new/page.tsx'))) bad.push('the page does not hand the Starter ideas to the wizard')
if (bad.length) {
  console.error('LIVE-3292: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3292: ok')
