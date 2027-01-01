import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const read = path => readFileSync(path, 'utf8')
const card = read('components/launch/gathering-progress.tsx')
for (const token of ["eq('owner_profile_id', ownerId)", "eq('host_id', ownerId)", "eq('status', 'published')", "eq('visibility', 'public')", "eq('is_cancelled', false)", "is('removed_at', null)", "eq('status', 'going')", "in('approval_status', ['approved', 'none'])"]) assert.ok(card.includes(token), token)
assert.doesNotMatch(card, /createAdminClient|\.insert\(|\.update\(|guest_email/)
assert.ok(read('app/(main)/launch/page.tsx').includes('<GatheringProgressCard'))
assert.ok(read('app/(main)/spaces/[slug]/settings/today/page.tsx').includes('!staffViewing && viewerProfileId === space.ownerProfileId'))
assert.match(read('lib/launch/gathering-progress.ts'), /72 \* 60 \* 60_000/)
