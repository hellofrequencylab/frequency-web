#!/usr/bin/env node
// SEC-055: the real Aikido code findings are closed (owner 2026-12-28: "fix all these issues"). Consequence
// measured on the shipped source:
//  1. build-library invite tokens are compared in constant time (no `invite_token === token`);
//  2. the event-gallery Loom copy only fetches a public https URL (no localhost / bare IP / internal host);
//  3. a `__proto__` key in stored JSON cannot reach Object.prototype through asset-url or slot binding.
import { readFileSync } from 'node:fs'
const fail = []
const access = readFileSync('lib/build-access/access.ts', 'utf8')
if (/invite_token\s*===\s*token/.test(access)) fail.push('build-access still compares invite tokens with ===')
if (!/function sameToken\(/.test(access)) fail.push('build-access has no constant-time compare')

const actions = readFileSync('app/(main)/events/admin-actions.ts', 'utf8')
const helper = actions.match(/function isPublicHttpsUrl\([\s\S]*?\n}\n/)
if (!helper) fail.push('event admin actions have no public-https guard')
else {
  const h = helper[0]
  if (!/protocol !== 'https:'/.test(h)) fail.push('guard does not require https')
  if (!/localhost/.test(h) || !/\.internal/.test(h)) fail.push('guard does not refuse localhost / internal names')
  if (!/\\d\{1,3\}/.test(h) || !/includes\(':'\)/.test(h)) fail.push('guard does not refuse bare IPv4 / IPv6 hosts')
  if (!/u\.username \|\| u\.password/.test(h)) fail.push('guard does not refuse credentials in the URL')
  if (!/redirect: 'error'/.test(actions)) fail.push('the fallback fetch follows redirects (a public URL could bounce to an internal one)')
  const fetchAt = actions.indexOf('await fetch(asset.url')
  const guardAt = actions.lastIndexOf('isPublicHttpsUrl(asset.url)', fetchAt)
  if (fetchAt < 0 || guardAt < 0 || fetchAt - guardAt > 200) fail.push('fetch(asset.url) is not behind isPublicHttpsUrl')
}
for (const f of ['lib/library/asset-ref.ts', 'lib/spaces/content-slots.ts']) {
  const src = readFileSync(f, 'utf8')
  if (!/=== '__proto__'\) continue/.test(src)) fail.push(`${f} copies a __proto__ key into a plain object`)
}
if (fail.length) { console.error('SEC-055 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('SEC-055 ok')
