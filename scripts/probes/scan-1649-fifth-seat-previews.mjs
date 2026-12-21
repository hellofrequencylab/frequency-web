#!/usr/bin/env node
// Fifth Seat link previews (SCAN-1649). Question: does a shared /build/ownership link unfurl with
// ownership, payment or refund wording before the invite gate? Exit 1 while chapterMetadata
// still publishes a chapter's summary as its title/description.
import { readFileSync } from 'node:fs'

const src = readFileSync(new URL('../../app/(brief)/build/ownership/chapters.ts', import.meta.url), 'utf8')
const fn = src.slice(src.indexOf('export function chapterMetadata'))
const f = []
if (/summary/.test(fn)) f.push('chapterMetadata still reads a chapter summary into the preview')
if (!/PREVIEW_DESCRIPTION/.test(fn)) f.push('chapterMetadata has no neutral preview description')
if (f.length) {
  console.log('FAIL SCAN-1649\n- ' + f.join('\n- '))
  process.exit(1)
}
console.log('PASS SCAN-1649: Fifth Seat previews are neutral')
