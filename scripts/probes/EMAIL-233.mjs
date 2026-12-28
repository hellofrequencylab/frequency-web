// EMAIL-233: the Results click map (EMAIL-222, canvas D8 / P8c) fills merge tags with their fallback words, so
// it never shows a raw {{contact.first_name}} where each reader saw their own name. Fails when the fill goes away.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/spaces/email-result.ts', 'utf8')
const bad = []
if (!src.includes("import { applyMergeTags } from '@/lib/email-studio/render'")) bad.push('the map has no merge tag fill')
if (!/const filled = html \? applyMergeTags\(html, \{\}, \{ fallbacks: MERGE_TAG_DEFAULT_FALLBACKS \}\) : ''/.test(src)) bad.push('the map shows raw merge tags')
if (!/return filled \? markClicks\(filled,/.test(src)) bad.push('the clicks are marked on the unfilled email')
if (bad.length) {
  console.error('EMAIL-233: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-233: the click map shows the words readers saw, not merge tags')
