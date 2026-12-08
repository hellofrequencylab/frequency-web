// LIVE-3175: the owner released the Jack Up the Vibe theme (2026-12-08). Its website theme is in the published allowlist, so a site
// saved in it is served, and it stays private: only the jack-up-the-vibe Space may wear it.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const failures = []
const state = read('lib/sites/editor/state.ts')
const style = read('lib/theme/site-style.ts')
if (!/WEBSITE_THEMES_LIVE[^\n]*'JackUpTheVibe'/.test(state)) failures.push('a site saved in Jack Up the Vibe is never served')
if (!/'jack-up-the-vibe': \['jack-up-the-vibe'\]/.test(style)) failures.push('the theme is no longer limited to its Space')
if (failures.length) {
  console.error(failures.map((failure) => `✗ ${failure}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-3175: Jack Up the Vibe websites are served, and only the jack-up-the-vibe Space may wear the theme')
