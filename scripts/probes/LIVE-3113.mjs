// LIVE-3113: Creator Lab, Leadership and the Admin console leave the left rail and ride the You pop-up at
// the rail's foot (owner, 2026-12-04). Measures the shell source: the rail's open face no longer draws the
// role sections, and the You panel does, ahead of its quick links.
import { readFileSync } from 'node:fs'

const src = readFileSync('components/frequency/members/shell/members-shell.tsx', 'utf8')
const fail = []
const cut = (start, end) => {
  const i = src.indexOf(start)
  const j = src.indexOf(end, i)
  return i < 0 || j < 0 ? '' : src.slice(i, j)
}
const leftFull = cut('const leftFull = (', 'const leftMicro = (')
const leftMicro = cut('const leftMicro = (', 'const standingLine = (')
const youPanel = cut('const youPanel = (', 'const leftTab = (')
if (!leftFull || !leftMicro || !youPanel) fail.push('could not find the rail faces or the You panel')
if (/workGroups\.map/.test(leftFull)) fail.push('the open rail still draws the role sections')
if (/workGroups\.map/.test(leftMicro)) fail.push('the folded rail still draws the role section icons')
const work = youPanel.indexOf('workGroups')
const quick = youPanel.indexOf('fqm-you-foot')
if (work < 0) fail.push('the You pop-up does not list the role doors')
else if (quick >= 0 && work > quick) fail.push('the role doors sit below the quick links')
if (fail.length) {
  console.error('LIVE-3113 FAIL:\n- ' + fail.join('\n- '))
  process.exit(1)
}
console.log('LIVE-3113 ok')
