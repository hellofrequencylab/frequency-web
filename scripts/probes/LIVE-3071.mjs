// LIVE-3071: the website editor's canvas shows the site as a visitor sees it. It handed SiteChrome the owner's admin
// links, so the canvas header menu ran on into "Admin: Website builder, Executive Overview, Yearly Calendar" and under
// the Edit header tag (owner 2026-12-03, danieltyack.com/admin/editor). Visitors never see those links.
import { readFileSync } from 'node:fs'

const bad = []
const canvas = readFileSync('components/sites/editor/canvas.tsx', 'utf8')
const page = readFileSync('components/sites/editor/editor-page.tsx', 'utf8')
const chrome = canvas.match(/<SiteChrome\b[^>]*>/)?.[0] ?? ''
if (!/\badmin=\{null\}/.test(chrome)) bad.push('the editor canvas hands SiteChrome admin links, so they show in the canvas menu')
if (/admin:\s*siteAdminLinks\(/.test(page)) bad.push('the editor page still builds admin links for the canvas')
if (bad.length) { console.error(bad.map((b) => `✗ ${b}`).join('\n')); process.exit(1) }
console.log('✓ LIVE-3071: the editor canvas menu carries no admin links')
