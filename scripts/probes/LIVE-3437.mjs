#!/usr/bin/env node
// LIVE-3437. Consequence: the public Travel theme page (/themes/travel, live since LIVE-3245) is in the sitemap like every
// other public theme page, so search engines are told it exists.
import { readFileSync } from 'node:fs'

if (!/\$\{SITE_URL\}\/themes\/travel`/.test(readFileSync('app/sitemap.ts', 'utf8'))) {
  console.error('LIVE-3437 FAIL\n  app/sitemap.ts does not list /themes/travel')
  process.exit(1)
}
console.log('LIVE-3437 ok: /themes/travel is in the sitemap')
