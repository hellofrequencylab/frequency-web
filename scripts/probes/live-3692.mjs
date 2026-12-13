#!/usr/bin/env node
// LIVE-3692: the "On this page" rail on /build/governance and /build/governance/coo stays in view on
// scroll. The rail is position:sticky; an ancestor with overflow:hidden (the section) makes the section
// a scroll container and the rail scrolls away with it. overflow:clip trims the aura without that.
import { readFileSync } from 'node:fs'
const fail = (m) => { console.error(m); process.exit(1) }
for (const [file, root] of [['app/(brief)/build/governance/governance.css', 'gv-root'], ['app/(brief)/build/governance/coo/coo.css', 'gc-root']]) {
  const css = readFileSync(file, 'utf8')
  if (!new RegExp(`\\.${root} \\.rail\\{position:sticky`).test(css)) fail(`${file}: the rail is no longer sticky`)
  const sec = css.match(new RegExp(`\\.${root} \\.sec\\{([^}]*)\\}`))
  if (!sec) fail(`${file}: no .sec rule`)
  if (/overflow(-[xy])?:(hidden|auto|scroll)/.test(sec[1])) fail(`${file}: .sec has overflow hidden/auto/scroll, so the sticky rail scrolls away`)
}
console.log('LIVE-3692 ok')
