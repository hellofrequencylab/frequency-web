// LIVE-2635 (owner, 2026-12-01): the avatar menu is account rows, Look (Light, Dark, System), Your view
// and Sign out. Appearance and Demo content left it, and Nocturne is no longer a look a member can pick
// anywhere (it is a Space theme, not Frequency's own). A member cookie still holding it renders Default.
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const read = (f) => readFileSync(f, 'utf8')
const code = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const nav = code('components/frequency/members/shell/nav.ts')
const menu = nav.slice(nav.indexOf('FQ_ACCOUNT_MENU'), nav.indexOf('\n]', nav.indexOf('FQ_ACCOUNT_MENU')))
assert.match(menu, /label: 'Settings'/, 'the menu slice is the account menu')
assert.doesNotMatch(menu, /label: 'Appearance'/, 'Appearance is not an avatar menu row')

assert.doesNotMatch(code('components/frequency/members/shell/account-tools.tsx'), /DemoToggle/, 'no Demo content switch in the avatar menu')

const skins = code('lib/theme/skins.ts')
assert.match(skins, /id: 'midnight'[\s\S]*?selectable: false,/, 'Nocturne is not selectable')
assert.match(code('lib/theme/server/resolve.ts'), /SELECTABLE_SKINS\.some\(\(s\) => s\.id === skin\) \? skin : DEFAULT_SKIN/, 'a withdrawn skin cookie resolves to Default')

const header = code('components/frequency/members/shell/header.tsx')
assert.match(header, /skins\.length > 1 &&/, 'the palette row only draws when there is a choice')

console.log('Avatar menu: no Appearance, no Demo content; Look is Light, Dark, System; Nocturne is not a member look.')
