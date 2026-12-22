#!/usr/bin/env node
// SCAN-1658: a sold download whose file sits in a PUBLIC Storage bucket can still be fetched after its
// signed link expires, because the signed URL names the object's path and the bucket serves that path
// publicly. Passes once the download hand-over (lib/commerce/download-links.ts) serves sold files from a
// private bucket. Static read, no render.
import { existsSync, readFileSync } from 'node:fs'

const file = 'lib/commerce/download-links.ts'
if (!existsSync(file)) process.exit(79)
const src = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ')
if (!/PRIVATE_BUCKET|['"][a-z-]+-private['"]/.test(src)) {
  console.error('SCAN-1658 FAIL: sold downloads are signed in whatever bucket holds them, so a file in a public bucket stays reachable by its public path')
  process.exit(1)
}
console.log('SCAN-1658 ok: sold downloads are served from a private bucket')
