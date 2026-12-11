#!/usr/bin/env node
// LIVE-3563 (owner 2026-12-11: "Make sure they are EXACT. There are many that are not representative of the theme layouts.").
// Consequence: the /themes gallery's Services kit shows the real Services website, Spotlight and email in every accent it offers, rendered
// from the theme's own code by scripts/render/theme-pages-shots.render.tsx + theme-showcase-shots.mjs. Before, the pictures were
// design-file pages: a photo-less hero and a different nav, and a website that kept Tide whatever accent was picked.
// The probe fails while any picture is still one of the retired ones (their sha256 prefixes below).
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'

const RETIRED = new Set(['e45d01eef81076ef','3fb15e0d824b9590','376100827cf48792','b711ab4d238ba96d','d9140facaa936e28','4ae98325d6aca4ae','fcf22b21260b952f','77a4898a27e69a4b','3a9af8a62fa569db','43988c314425f38a','a202a9cf8c05bb28','49d5418faf58643f','66aa52d5141e3203','31db363d4204dee1','255acf3dae35cffa','a452f38cd4b0976b','4465e1d9696dd6be','264fd02ee91b72da',])
const bad = []
for (const a of 'tide signal bloom ember fern iris'.split(' ')) for (const s of ['site', 'spot', 'email']) {
  const f = `public/themes-index/s/themes/services/shots/${a}-${s}.webp`
  if (!existsSync(f) || !existsSync(f.replace('.webp', '.sm.webp'))) { bad.push(`missing ${f} or its phone copy`); continue }
  if (RETIRED.has(createHash('sha256').update(readFileSync(f)).digest('hex').slice(0, 16))) bad.push(`${f} is still the retired picture, not a render of the theme`)
}
if (bad.length) {
  console.error(`LIVE-3563 FAIL\n  ${bad.join('\n  ')}`)
  process.exit(1)
}
console.log('LIVE-3563 ok: the /themes Services kit shows real Services renders in every accent')
