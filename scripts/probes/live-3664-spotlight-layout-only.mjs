// LIVE-3664: the Space Spotlight editor picks a layout only, never a theme. The Spotlight wears the Space's theme, which is
// chosen where themes are set (the Space's website). Supersedes LIVE-2274 (theme row) and carries LIVE-2455's tab checks.
import { readFileSync } from 'node:fs'
const ed = readFileSync('components/spotlight/space-spotlight-editor.tsx', 'utf8')
const act = readFileSync('app/(main)/spaces/[slug]/manage/spotlight/actions.ts', 'utf8')
const page = readFileSync('app/(main)/spaces/[slug]/manage/spotlight/page.tsx', 'utf8')
const checks = [
  ['the editor has no Theme row', !/aria-label="Theme"/.test(ed) && !/onTheme|setSpaceSpotlightTheme|themes\./.test(ed)],
  ['the "One theme for your Spotlight" copy is gone', !/One theme for your Spotlight/.test(ed)],
  ['the console action can no longer set a theme', !/setSpaceSpotlightTheme|applyMegaTheme/.test(act)],
  ['the page passes no theme list', !/themes=\{/.test(page) && !/PREVIEW_KITS/.test(page)],
  ['the layout picker stays, on a Layout tab', /aria-label="Look"/.test(ed) && /onLook\(o\.look\)/.test(ed) && /\{ value: 'look', label: 'Layout' \}/.test(ed)],
  ['a theme with no layouts says the Spotlight wears the Space theme', /tab === 'look' && \(!looks \|\| looks\.options\.length === 0\)/.test(ed)],
  ['LIVE-2455: opens on the Page tab', /useState<'page' \| 'look' \| 'share'>\('page'\)/.test(ed)],
  ['LIVE-2455: stats live on their own tab', /tab === 'share' && published && clicks/.test(ed)],
  ['LIVE-2455: a phone switches between Edit and Preview', /label="Edit or preview"/.test(ed)],
]
let bad = 0
for (const [l, ok] of checks) { console.log(`${ok ? 'ok  ' : 'FAIL'} ${l}`); if (!ok) bad++ }
process.exit(bad ? 1 : 0)
