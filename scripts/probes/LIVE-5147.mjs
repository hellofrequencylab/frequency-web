import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

assert.ok(readFileSync("components/loom/loom-picker.tsx", 'utf8').includes("<PickerSession key="), "LIVE-5147 loom-picker.tsx 1")
assert.ok(readFileSync("components/ui/image-upload.tsx", 'utf8').includes("await saveToLoom(raw)"), "LIVE-5147 ui/image-upload.tsx 2")
assert.ok(readFileSync("components/ui/multi-image-upload.tsx", 'utf8').includes("await saveToLoom(raw)"), "LIVE-5147 multi-image-upload.tsx 3")
assert.ok(readFileSync("components/admin/inline/inline-cover.tsx", 'utf8').includes("return persistCover(res.url, res.id)"), "LIVE-5147 inline-cover.tsx 4")
assert.ok(readFileSync("lib/loom/authorized-image-upload.ts", 'utf8').includes("true, profileId)"), "LIVE-5147 authorized-image-upload.ts 5")
