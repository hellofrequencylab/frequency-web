import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
// LIVE-3173: the weekly guidance watch reads Google's current AI optimization guide, not the old address that now
// redirects (redirects are off, so the old address made every run fail and the cron went stale on 2026-12-07).
const src = readFileSync(new URL('../../lib/ai/discovery-guidance-watch.ts', import.meta.url), 'utf8')
assert.ok(src.includes("url: 'https://developers.google.com/search/docs/fundamentals/ai-optimization-guide'"), 'google_ai_features must read the AI optimization guide')
assert.ok(src.includes("heading: 'Optimizing your website for generative AI features on Google Search'"), 'heading must match the guide H1')
assert.ok(!src.includes('/search/docs/appearance/ai-features'), 'the redirecting address must be gone')
assert.ok(src.includes("id: 'google_ai_features'"), 'the id stays so the stored baseline is compared, not replaced')
console.log('ok: LIVE-3173 guidance watch reads the moved Google page')
