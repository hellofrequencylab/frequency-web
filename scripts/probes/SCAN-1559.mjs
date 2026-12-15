#!/usr/bin/env node
// SCAN-1559: the former extensionless root Open Graph image address remains a permanent alias
// for the canonical static JPEG, rather than returning the live 404 Search Console reported.
import { existsSync, readFileSync, statSync } from 'node:fs'

const config = readFileSync('next.config.ts', 'utf8')
// LIVE-3878: the rule may carry a `has: host` condition (Frequency's own host only), so a member website keeps serving its own
// card at the same path; the alias for frequencylocal.com itself is unchanged.
const expected = /\{\s*source:\s*'\/opengraph-image',\s*(?:has:\s*\[[^\]]*\],\s*)?destination:\s*'\/opengraph-image\.jpg',\s*permanent:\s*true\s*\}/
const imagePath = 'app/opengraph-image.jpg'
const image = existsSync(imagePath) ? readFileSync(imagePath) : Buffer.alloc(0)
const isJpeg = image.length >= 3 && image[0] === 0xff && image[1] === 0xd8 && image[2] === 0xff

if (!expected.test(config)) {
  console.error('SCAN-1559: /opengraph-image does not permanently redirect to /opengraph-image.jpg')
  process.exit(1)
}
if (!isJpeg || statSync(imagePath).size === 0) {
  console.error('SCAN-1559: the redirect target is not a non-empty JPEG file')
  process.exit(1)
}

console.log('SCAN-1559: the legacy image URL permanently targets the current root JPEG')
