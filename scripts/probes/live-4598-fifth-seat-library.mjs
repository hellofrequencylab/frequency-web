// LIVE-4598: the Fifth Seat library chapters say the model the owner chose. Fails while a chapter still
// gives the people a fifth of the company (the earlier 60 / 20 / 20 model), while the calculator does not
// start the Commons at 25% or lets it fall below that, while a price for a part of the company can still
// be typed in, or when a chapter loses its invite gate or its noindex line. It reads the chapter sources.
// A test is not a chapter: tests may quote an old figure to refuse it, so the wording scan skips them.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }

const dir = 'app/(brief)/build/ownership'
if (!existsSync(dir)) fail(`${dir} is missing`)

// Every source a chapter is made of, tests aside.
const sources = []
const walk = (folder) => {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    const name = entry.name
    const path = join(folder, name)
    if (entry.isDirectory()) walk(path)
    else if (/\.tsx?$/.test(name) && !/\.test\.tsx?$/.test(name)) sources.push(path)
  }
}
walk(dir)

// The old stake, as it was written: 20% for the people, 60% for the first owners, and the names the
// earlier model gave those shares.
const oldStake = [
  [/\b20\s?%/, 'says 20%'],
  [/\b60\s?%/, 'still carries the 60% figure'],
  [/\ba fifth\b/i, 'says the people own a fifth'],
  [/\bcoopPct\b/, 'still has the fixed coopPct stake'],
  [/\b(founderPct|womenPct|sellerPct)\b/, 'still has the earlier model\'s share names'],
]
// A buy-in priced from a company value is a share price. No input for one may come back.
const priced = [
  [/EQUITY_VALUE|equityValue|company value/i, 'takes a company value'],
  [/pricePerPoint|price per point|per 1\s?%/i, 'prices a point of the company'],
]
for (const path of sources) {
  const text = readFileSync(path, 'utf8')
  for (const [pattern, what] of oldStake) if (pattern.test(text)) fail(`${path} ${what}: the Commons holds 25%`)
  for (const [pattern, what] of priced) if (pattern.test(text)) fail(`${path} ${what}: no share or unit price belongs in the library`)
}

// The calculator starts where the chosen model starts, and the Commons can never be set below it.
const model = read(`${dir}/ownership-model.ts`)
if (!model) fail(`${dir}/ownership-model.ts is missing`)
const defaults = /export const DEFAULTS\b[^\n]*(?:\n(?!\n)[^\n]*)*/.exec(model)?.[0] ?? ''
if (!/\bcommonsPct:\s*25\b/.test(defaults)) fail(`${dir}/ownership-model.ts does not default the Commons to 25`)
if (!/\bcommonsPct:\s*\[\s*25\s*,/.test(model)) fail(`${dir}/ownership-model.ts lets the Commons be set below 25`)

// The two proofs the row leans on: the model test pins the defaults and the page test proves the gate.
const modelTest = read(`${dir}/ownership-model.test.ts`)
if (!/commonsPct:\s*25\b/.test(modelTest)) fail(`${dir}/ownership-model.test.ts no longer pins the Commons default`)
if (!/reinvest:\s*25,\s*builders:\s*40,\s*people:\s*25,\s*care:\s*10/.test(modelTest)) fail(`${dir}/ownership-model.test.ts no longer pins the seasonal split`)
const pageTest = read(`${dir}/page.test.ts`)
if (!pageTest.includes("toBe('locked')") || !pageTest.includes('toHaveBeenLastCalledWith(slug)')) {
  fail(`${dir}/page.test.ts no longer proves the gate on every chapter`)
}

// Four chapters, four routes, each behind its own invite and out of search.
const chapters = [
  ['ownership', 'page.tsx'],
  ['ownership-founders', 'founders/page.tsx'],
  ['ownership-coop', 'co-op/page.tsx'],
  ['ownership-governance', 'governance/page.tsx'],
]
for (const [slug, file] of chapters) {
  const path = `${dir}/${file}`
  const page = read(path)
  if (!page) fail(`${path} is missing`)
  const gate = new RegExp(`const locked = await buildGate\\('${slug}'\\)\\s*\\n\\s*if \\(locked\\) return locked`)
  if (!gate.test(page)) fail(`${path} lost its buildGate('${slug}') call`)
  if (!/export const metadata = \{[^}\n]*\brobots: LINK_ONLY_ROBOTS\b[^}\n]*\}/.test(page)) fail(`${path} lost LINK_ONLY_ROBOTS`)
  if (!page.includes(`chapterMetadata('${slug}')`)) fail(`${path} no longer uses the neutral link preview`)
}
console.log('ok')
