// SCAN-1650: three public-page controls whose accessible name did not match what a person sees
// (found by the 2026-12-22 production axe pass, SCAN-1032). Fails while any of them regresses.
import { readFileSync } from 'node:fs'
const bad = []
const chrome = readFileSync('components/frequency/members/space/space-chrome.tsx', 'utf8')
const cover = chrome.match(/<div\s+className="fqs-cover-img"[\s\S]*?\/>/)
if (!cover) bad.push('space-chrome.tsx: the Space cover photo div is gone; re-point this probe')
else if (/role="img"/.test(cover[0]) || !/aria-hidden="true"/.test(cover[0])) bad.push('space-chrome.tsx: the decorative cover photo must be aria-hidden, not an unnamed role="img"')
const share = readFileSync('components/spaces/space-share-button.tsx', 'utf8')
if (!/aria-label=\{iconOnly \? [^:]+: `QR[^`]*`\}/.test(share)) bad.push('space-share-button.tsx: the labelled QR button must keep "QR" at the start of its accessible name')
const studio = readFileSync('components/frequency/site/pages/create-space/create-space-studio.tsx', 'utf8')
const seg = studio.match(/<button[^>]*className="cs-seg"[^>]*>/)
if (!seg) bad.push('create-space-studio.tsx: the step segment button is gone; re-point this probe')
else if (!/aria-label=\{`\$\{seg\.short\}/.test(seg[0])) bad.push('create-space-studio.tsx: each step segment name must start with its visible text (seg.short)')
if (bad.length) { console.error(bad.join('\n')); process.exit(1) }
console.log('SCAN-1650 ok: Space cover hidden, QR button and step segments named by what they show')
