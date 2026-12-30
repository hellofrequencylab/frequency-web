import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// SCAN-1705: the sold-download copier's public bucket list must match production, where SEC-083
// (20270406090000) made `posts` private. A private bucket listed as public copies files for nothing.
const migration = readFileSync('supabase/migrations/20270406090000_private_post_photos.sql', 'utf8')
assert.match(migration, /update storage\.buckets set public = false where id = 'posts'/)
const src = readFileSync('lib/commerce/download-links.ts', 'utf8')
const set = src.match(/const PUBLIC_BUCKETS[^\n]*new Set\(\[([^\]]*)\]\)/)
assert.ok(set, 'PUBLIC_BUCKETS not found')
assert.ok(!/'posts'/.test(set[1]), 'posts is private in production but still listed as public')
