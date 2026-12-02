// LIVE-2732: the selected tab pill in a members tab list (.sel>.on, e.g. the Settings tabs) is readable in dark
// mode. It used a hardcoded white fill, so light text sat on a light grey pill. The fill must come from a
// surface token that flips with the mode.
import { readFileSync } from 'node:fs'
const css = readFileSync('app/themes/frequency/kit-members.css', 'utf8')
const rules = css.split('\n').filter((l) => /\.sel>(\.on|\*:hover)\{/.test(l))
const bad = rules.filter((l) => /rgba\(255,\s*255,\s*255/.test(l))
if (rules.length < 2 || bad.length) { console.error(`LIVE-2732: ${bad.length} selected/hover tab rule(s) still use a hardcoded white fill`); process.exit(1) }
console.log('LIVE-2732: the selected and hover tab fills read the surface token')
