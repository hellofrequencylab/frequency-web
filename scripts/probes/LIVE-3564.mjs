#!/usr/bin/env node
// LIVE-3564 (owner 2026-12-11: "Make sure they are EXACT. There are many that are not representative of the theme layouts.").
// Consequence: the /themes gallery's Cyber Witch kit shows the real Cyber Witch website, Spotlight and email in every accent it offers, rendered
// from the theme's own code by scripts/render/theme-pages-shots.render.tsx + theme-showcase-shots.mjs. Before, the pictures were the
// design's own surface pages ("Your work, in five words.", a CYBER Witch logo), not what a Cyber Witch site draws.
// The probe fails while any picture is still one of the retired ones (their sha256 prefixes below).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const RETIRED = new Set(['331414760c23ba5d','eb71216c0ce17336','d9c7780d120732a8','58fcd645bb19c3a4','36de274f7cc2bf4f','c96712a1d82ffbb4','4f590d0910c3e86d','a5b634bd3d6e98d0','a8a5af1c1c3b9c27','bc3001f20ea0604e','6ac96b99fa23d22a','ed303640a4cfefbe','726404bfe930d5c0','5aa0792acd5f4238','e31e06308726502d',])
const bad = []
for (const a of 'hex absinthe ice blood venom'.split(' ')) for (const s of ['site', 'spot', 'email']) {
  const f = `public/themes-index/s/themes/cyberwitch/shots/${a}-${s}.webp`
  if (!existsSync(f) || !existsSync(f.replace('.webp', '.sm.webp'))) { bad.push(`missing ${f} or its phone copy`); continue }
  if (RETIRED.has(createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16))) bad.push(`${f} is still the retired picture, not a render of the theme`)
}
if (bad.length) {
  console.error(`LIVE-3564 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3564 ok: the /themes Cyber Witch kit shows real Cyber Witch renders in every accent')
