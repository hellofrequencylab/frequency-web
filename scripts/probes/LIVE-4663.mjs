// LIVE-4663: every member surface is light, marketing pages stay dark (owner 2026-12-22, ADR-2033).
// The pre-paint bootstrap only ever strips `.dark`, no light/dark control is left in the avatar menu or
// Settings, and the public site shell still defaults to the dark Stage surface.
// Run: node scripts/probes/LIVE-4663.mjs
import fs from 'node:fs'

const read = (f) => fs.readFileSync(f, 'utf8')
const bad = []
const mode = read('lib/theme/mode.ts')
const boot = mode.slice(mode.indexOf('export const THEME_BOOTSTRAP_SCRIPT'))
if (!/classList\.remove\('dark'\)/.test(boot)) bad.push('the pre-paint bootstrap does not strip .dark')
if (/classList\.(toggle|add)\(\s*'dark'/.test(boot)) bad.push('the pre-paint bootstrap can still add .dark')
if (/prefers-color-scheme/.test(boot)) bad.push('the pre-paint bootstrap still reads the OS colour scheme')
for (const f of ['app/(main)/settings/mode-switcher.tsx', 'lib/theme/apply-mode.ts', 'components/layout/theme-mode-sync.tsx'])
  if (fs.existsSync(f)) bad.push(`${f} (the old light/dark machinery) is back`)
const header = read('components/frequency/members/shell/header.tsx')
if (/Light or dark|label: 'Dark'/.test(header)) bad.push('the avatar menu still offers light or dark')
if (/light or dark/i.test(read('components/frequency/members/settings/settings-body.tsx').replace(/\/\/.*|\{\/\*[\s\S]*?\*\/\}/g, '')))
  bad.push('Settings still offers light or dark')
if (!/surface = 'stage'/.test(read('components/frequency/site/shell/site-shell.tsx'))) bad.push('the public site shell no longer defaults to the dark Stage surface')
if (bad.length) {
  console.error('LIVE-4663 FAIL\n - ' + bad.join('\n - '))
  process.exit(1)
}
console.log('LIVE-4663 OK: member surfaces are always light, marketing keeps the dark Stage')
