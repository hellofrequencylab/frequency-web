import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read=p=>readFileSync(p,'utf8')
const store=read('lib/qr/member-designs.ts')
for (const part of ['getCachedUser()', 'getMyProfileId()', 'public !== false', 'upsert: false', 'readStaticDesign(', 'qr-studio/']) assert.ok(store.includes(part),part)
assert.ok(read('lib/account-erasure.ts').includes('qr-studio/'))
const transfer=read('lib/apps/studio-client.ts')
for (const part of ['event.origin','event.source','postMessage','expires']) assert.ok(transfer.includes(part))
assert.doesNotMatch(transfer,/localStorage|sessionStorage|document\.cookie/)
assert.match(read('app/(marketing)/tools/library/page.tsx'), /getCachedViewerProfile/)
