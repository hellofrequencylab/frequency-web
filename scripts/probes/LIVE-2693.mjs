// LIVE-2693: a built preview serves a Site at /hosted/<host> on its own *.vercel.app address, and nowhere else.
import { readFileSync } from 'node:fs'

const host = readFileSync('lib/sites/host.ts', 'utf8')
const proxy = readFileSync('proxy.ts', 'utf8')
const test = readFileSync('lib/sites/host.test.ts', 'utf8')
const bad = []
if (!/previewHosted && isHostedPath\(pathname\)[^\n]*h\.endsWith\('\.vercel\.app'\)/.test(host)) bad.push('routeSiteHost has no preview-only /hosted arm limited to *.vercel.app')
if (!/previewHosted: process\.env\.VERCEL_ENV === 'preview'/.test(proxy)) bad.push('proxy.ts does not turn the arm on for preview builds only')
if (!/serves \/hosted\/<host> on a built preview address only/.test(test)) bad.push('no test pins that production and site domains still 404 /hosted')
if (bad.length) { console.error(bad.map((b) => `✗ ${b}`).join('\n')); process.exit(1) }
console.log('✓ LIVE-2693: built previews serve a Site at /hosted/<host>')
