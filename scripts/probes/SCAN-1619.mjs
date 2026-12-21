// SCAN-1619: a /build library PDF is behind the same gate as its page. On 2026-12-14 the COO role PDF (working
// valuation, buy-in price, profit split) and the COO job description PDF opened for anyone at their public URLs while
// the pages beside them were gated (owner ruling 2026-12-13: gate everything in /build). The proxy now rewrites both
// URLs to /build/file, which serves the bytes only to a viewer who may open the file's item.
import { readFileSync, existsSync } from 'node:fs'
const fail = (m) => { console.error('SCAN-1619: ' + m); process.exit(1) }
if (!existsSync('lib/build-access/files.ts')) fail('no gated file table')
const table = readFileSync('lib/build-access/files.ts', 'utf8')
for (const [file, item] of [['frequency-coo-role-and-requirements.pdf', 'coo'], ['frequency-coo-job-description.pdf', 'coo-job']]) {
  if (!table.includes(`'/downloads/${file}': '${item}'`)) fail(`${file} is not tied to its /build item`)
}
const proxy = readFileSync('proxy.ts', 'utf8')
if (!/GATED_BUILD_FILES, pathname\)\) \{[\s\S]{0,200}BUILD_FILE_ROUTE/.test(proxy)) fail('the proxy still lets a /build PDF be served as a static file')
const routePath = 'app/(brief)/build/file/route.ts'
if (!existsSync(routePath)) fail('no gated file route')
const route = readFileSync(routePath, 'utf8')
if (!/!viewer\.profileId \|\| !viewer\.openable\.has\(item\)/.test(route) || route.includes('viewer.isStaff')) fail('the file route does not ask the library gate')
if (!route.includes("'public', 'downloads', 'frequency-coo-role-and-requirements.pdf'") || !route.includes("'public', 'downloads', 'frequency-coo-job-description.pdf'")) fail('the file route does not read each PDF by a literal path')
console.log('ok')
