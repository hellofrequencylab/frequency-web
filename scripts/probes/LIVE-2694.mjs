// LIVE-2694: a Site page carries its theme skin CSS once. Today it ships twice: in the <style> tag and again in
// the RSC flight payload, because a server component renders it. The fix renders the skin from a client
// component that only reads the CSS during server rendering (the browser bundle gets a stub).
import { existsSync, readFileSync } from 'node:fs'

const bad = []
const file = 'components/sites/site-skin-style.tsx'
if (!existsSync(file)) bad.push(`${file} does not exist`)
else if (!/^'use client'/.test(readFileSync(file, 'utf8'))) bad.push(`${file} is not a client component`)
if (/<style>\{nk \? skinCss\(/.test(readFileSync('components/sites/site-chrome.tsx', 'utf8'))) bad.push('site-chrome still renders the skin CSS in a server <style>, so it rides the flight payload too')
if (bad.length) { console.error(bad.map((b) => `✗ ${b}`).join('\n')); process.exit(1) }
console.log('✓ LIVE-2694: the theme skin CSS ships once per Site page')
