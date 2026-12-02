#!/usr/bin/env node
// LIVE-2906 (R10, R12, R13; owner rulings 2026-12-02, ADR-2006): the help center and the canon docs name the same
// three plans, Crew, Business and Collective. Joining free is a line, a free Space is not a plan, Crew runs your
// own Space, and the first-year offer is "Founding" (never "Beta pricing"). Reads source only; exits 1 with the
// list of what is missing.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const must = (file, re, why) => { if (!re.test(read(file))) bad.push(`${file}: ${why}`) }
const never = (file, re, why) => { if (re.test(read(file))) bad.push(`${file}: ${why}`) }

// Help center.
const help = 'content/help'
never(`${help}/spaces/plans-and-pricing.md`, /Learn the tier ladder|\(the free plan\)|A free Space is a real plan|Stay on the free Space/, 'still teaches the six-tier ladder or a free Space plan')
must(`${help}/spaces/plans-and-pricing.md`, /## Learn the three plans/, 'no three-plan section')
must(`${help}/spaces/plans-and-pricing.md`, /\*\*Non Profit\*\* is a switch/, 'Non Profit is not a switch')
must(`${help}/spaces/beta-pricing.md`, /^title: Founding Year and the beta$/m, 'the beta article is still titled The Beta offer')
never(`${help}/spaces/collective.md`, /Crew hosts, a Space runs/, 'still names the six-tier ladder')
must(`${help}/membership/crew.md`, /\*\*Run your own Space\.\*\*[^\n]*switch on for Crew as the rollout/, 'Crew does not name the Space tools and the rollout')
must(`${help}/membership/what-crew-keeps-free.md`, /Crew runs your own Space/, 'the what-do-I-get answer does not name the Space tools')
never(`${help}/spaces/create-a-space.md`, /A free Space comes with Crew/, 'still says a free Space comes with Crew')
never(`${help}/spaces/teaching-across-studios.md`, /Start with a free Space|Opening a Space is free/, 'still promises a free Space')
never(`${help}/spaces/get-paid.md`, /Hosting stays free, so you can build everything on a free Space/, 'still says hosting stays free')
never(`${help}/spaces/billing.md`, /Hosting is free, and it stays free/, 'still says hosting is free')
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]))
for (const f of walk(help).filter((f) => f.endsWith('.md'))) {
  const src = read(f).replaceAll('/help/spaces/beta-pricing', '')
  if (/\[The Beta offer\]|beta pricing|early pricing/i.test(src)) bad.push(`${f}: still says Beta pricing or The Beta offer`)
  if (/the free plan/i.test(src)) bad.push(`${f}: still calls a free Space "the free plan"`)
}

// Canon docs.
must('docs/NAMING.md', /AMENDED \(\[ADR-2006\]\(DECISIONS\.md\), 2026-12-02[\s\S]*?three\s+plans, Crew, Business and Collective/, 'NAMING has no three-plan amendment')
must('docs/NAMING.md', /HISTORY \(superseded by the 2026-12-02 bullet above\)/, 'NAMING still presents the six-tier ladder as live')
must('docs/PRICING.md', /## ✅ CURRENT \(three public plans\)/, 'PRICING has no three-plan banner')
never('docs/PRICING-OPERATIONS.md', /The ladder is five tiers|is set to `2026-09-01`|the free Space is a real plan/, 'PRICING-OPERATIONS still teaches the five-tier ladder or the Sept 1 clock')
must('docs/CONTENT-VOICE.md', /AMENDED \(\[ADR-2006\]/, 'CONTENT-VOICE has no three-plan amendment')
never('docs/CONTENT-VOICE.md', /Free Space, then Business/, 'a persona path still starts on a free Space')
must('docs/CHANGELOG.md', /\*\*Pricing is three plans: Crew, Business and Collective\.\*\*/, 'no changelog entry for the three plans')
must('docs/ledger/adr/ADR-2006.md', /^## ADR-2006: Three public plans/, 'no ADR fragment for the ruling')

// R9 in the marketing kit: a free Space is promised only with the beta.
never('docs/marketing/free-spotlight-ad-pack.md', /A free Space comes with it|what it costs \(free\)/, 'the Spotlight ad still promises a free Space with no beta')
if (bad.length) {
  console.error(`LIVE-2906: ${bad.length} surface(s) still off the three plans:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2906: the help center and the canon docs name the same three plans')
