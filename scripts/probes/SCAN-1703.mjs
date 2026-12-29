import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path, 'utf8')
assert.match(read('lib/analytics/dashboard.ts'), /code !== 'PGRST202'\) throw/)
assert.match(read('lib/fifth-seat/reservations.ts'), /code === 'PGRST202'[^}]*return null/)
assert.match(read('app/(main)/admin/page.tsx'), /dash.byType === null[\s\S]*?<ActivityUnavailable/)
assert.match(read('app/(main)/admin/fifth-seat/page.tsx'), /eventCounts === null \? null : startedAndFinished/)
