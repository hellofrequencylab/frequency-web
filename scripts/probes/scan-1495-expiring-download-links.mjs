#!/usr/bin/env node
// SCAN-1495: a paid download is handed over as a link that expires, not the file's permanent public address.
// Static read, no render (probe CPU ceiling). Passes when lib/commerce signs Storage download URLs with an expiry
// and the order receipt (lib/commerce/order-receipt.ts) hands buyers that signed link.
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const dir = 'lib/commerce'
if (!existsSync(dir)) process.exit(79)
const files = readdirSync(dir).filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
const signer = files.find((f) => {
  const src = readFileSync(`${dir}/${f}`, 'utf8')
  return /createSignedUrl\(/.test(src) && /download/i.test(src)
})
const bad = []
if (!signer) bad.push('no lib/commerce module signs download links with createSignedUrl, so buyers get a permanent public address they can share')
const receipt = existsSync(`${dir}/order-receipt.ts`) ? readFileSync(`${dir}/order-receipt.ts`, 'utf8') : ''
if (signer && !receipt.includes(signer.replace(/\.ts$/, ''))) bad.push(`order-receipt.ts does not use ${signer} for download hand-over`)
if (bad.length) {
  console.error(bad.join('\n'))
  process.exit(1)
}
console.log(`SCAN-1495: download links are signed and expire (${signer})`)
