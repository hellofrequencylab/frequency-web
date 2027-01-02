import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

assert.ok(readFileSync("app/(main)/admin/circles/circles-client.tsx", 'utf8').includes("initial?.space_id ?? 'mine'"), "LIVE-5148 circles-client.tsx 1")
assert.ok(readFileSync("components/admin/modules/circle-settings-module.tsx", 'utf8').includes("data.spaceId ?? 'mine'"), "LIVE-5148 circle-settings-module.tsx 2")
assert.ok(readFileSync("app/(main)/(marketplace)/housing/new/housing-form.tsx", 'utf8').includes("loomScopeKey=\"mine\""), "LIVE-5148 housing-form.tsx 3")
assert.ok(readFileSync("components/studio/market/listing-builder.tsx", 'utf8').includes("loomScopeKey=\"mine\""), "LIVE-5148 listing-builder.tsx 4")
assert.ok(readFileSync("app/(main)/circles/admin-actions.ts", 'utf8').includes("contentLoomSpace(circle.space_id, await loadRootSpaceId())"), "LIVE-5148 circles/admin-actions.ts 5")
assert.ok(readFileSync("app/(main)/admin/circles/page.tsx", 'utf8').includes("contentLoomSpace(row.space_id, root)"), "LIVE-5148 admin/circles/page.tsx 6")
