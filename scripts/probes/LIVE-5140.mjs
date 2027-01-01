// The guest can take a portable QR design and verify the generated image without visiting its link.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const ui = readFileSync('components/frequency/site/pages/tools/static-code.tsx', 'utf8')
assert.ok(ui.includes('download="qr-design.json"') && ui.includes('readStaticDesign('), 'missing QR design export and recovery')
assert.ok(ui.includes('renderStaticDesign(') && ui.includes('checkStaticPng('), 'missing print export or local scan check')
const codec = readFileSync('lib/qr/static-design.ts', 'utf8')
assert.ok(codec.includes('staticTarget(') && codec.includes('margin: 4'), 'destination validation or clear border missing')
assert.ok(codec.includes('jsqr') && codec.includes('?.data ==='), 'PNG check must compare the decoded value')
assert.doesNotMatch(codec, /fetch\(|localStorage|sessionStorage|XMLHttpRequest/)
