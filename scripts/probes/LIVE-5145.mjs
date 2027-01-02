import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

for (const field of ['image-upload', 'multi-image-upload']) {
  const text = readFileSync('components/ui/' + field + '.tsx', 'utf8')
  assert.match(text, /\.upload\(path, file, \{[^}]*upsert: false/, field + ' must insert a fresh object')
  assert.doesNotMatch(text, /upsert:\s*true/, field + ' must never overwrite the source')
  assert.match(text, /onEdited=\{\(\{ file \}\) => (pick|addFiles)\(/, field + ' must return failures to the editor')
}
