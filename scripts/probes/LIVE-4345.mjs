#!/usr/bin/env node
// LIVE-4345: /themes/celestial is a full feature page like Travel's, with real pictures of the theme (Website, Spotlight, Space page,
// Email, and the Night Website and Email) rendered from its own code, never the "picture on the way" placeholder of the generic kit page.
import { existsSync, readFileSync } from 'node:fs'

const fail = []
const data = readFileSync('lib/themes/theme-feature-data.ts', 'utf8')
if (!/\|\| id === 'celestial'/.test(data.match(/export const isThemeFeatureId[^\n]*/)?.[0] ?? '')) fail.push('/themes/celestial is not a feature page')
if (!/^  celestial: \{\n    id: 'celestial',/m.test(data)) fail.push('no Celestial feature copy')
for (const f of ['site', 'spot', 'spacedesk', 'email', 'night/site', 'night/spot', 'night/email']) {
  if (!existsSync(`public/brand/theme-pages/celestial/${f}.jpg`)) fail.push(`missing picture ${f}.jpg`)
}
if (fail.length) {
  console.error(`LIVE-4345 FAIL:\n  ${fail.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-4345 ok: /themes/celestial is a feature page with real pictures of the theme')
