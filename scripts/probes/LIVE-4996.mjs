import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/apps/tool-result.ts', 'utf8')
assert.match(src, /counted \? 'repeat_download' : 'task_complete'/)
assert.match(src, /proxy: 'download_started'/)
for (const code of [
  readFileSync('components/frequency/site/pages/tools/guest-studio.tsx', 'utf8'),
  readFileSync('components/frequency/site/pages/tools/static-code.tsx', 'utf8'),
]) {
  assert.match(code, /resultCounter\(/)
  assert.doesNotMatch(code, /'task_complete'/)
}
