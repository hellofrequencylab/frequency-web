#!/usr/bin/env node
// LIVE-2904 (R10, R13; owner rulings 2026-12-02, ADR-2006): the answer-engine corpora, onboarding, nudges, the
// trial email and Vera name the same three plans, Crew, Business and Collective. Joining free is a line, a free
// Space is not a plan, and code reads the one beta end date from lib/core/launch-dates.ts. The spine itself is
// PLAN_STORY (LIVE-2754's probe owns it); the help center and canon docs are LIVE-2906. Reads source only; exits 1
// with the list of what is missing.
import { existsSync, readFileSync } from 'node:fs'

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const must = (file, re, why) => { if (!re.test(read(file))) bad.push(`${file}: ${why}`) }
const never = (file, re, why) => { if (re.test(read(file))) bad.push(`${file}: ${why}`) }

const story = 'lib/pricing/plan-story.ts'
never(story, /Six tiers|Host free with Crew|Hosting a Space is free|hosting it is free/, 'PLAN_STORY still teaches the six-tier ladder or free hosting')

// R13: one beta end date, read from lib/core/launch-dates.ts, never typed.
never('lib/marketing/quick-answers.ts', /January 31, 2027/, 'a quick answer types the beta end date')
must('lib/marketing/quick-answers.ts', /BETA_ENDS_DAY_LABEL/, 'quick answers do not read the beta end date')

// The answer-engine corpora: three plans, with the rest on one line beside them.
must('lib/pricing/pricing-page.ts', /const PUBLIC_PLAN_IDS = \['crew', 'business', 'collective'\]/, 'no PUBLIC_PLAN_IDS for the three plans')
must('lib/pricing/pricing-page.ts', /for \(const o of publicPlanOfferings\(all\)\)/, 'pricingLadderSummary still prints every offering')
for (const f of ['app/llms.txt/route.ts', 'app/llms-full.txt/route.ts']) {
  must(f, /publicPlanOfferings\(/, 'does not read the three public plans')
  must(f, /besidePlansLine\(/, 'does not carry the line beside the three plans')
  never(f, /hosting is free with Crew|two months free|### The tier ladder|The whole ladder/, 'still prints the old ladder or a typed discount')
}

// Onboarding, nudges, emails and Vera.
must('lib/core/launch-dates.ts', /export const BETA_ENDS_FULL_LABEL = `\$\{BETA_ENDS_DAY_LABEL\}, \$\{BETA_ENDS_ON\.slice\(0, 4\)\}`/, 'no beta end label read from the constants')
must('lib/onboarding/vera-welcome.ts', /BETA_ENDS_FULL_LABEL/, 'Vera does not read the beta end date')
// The beta runs THROUGH its last day, so the stays-free line says "by", never "before".
never('lib/onboarding/vera-welcome.ts', /open before \$\{BETA_ENDS_FULL_LABEL\}/, 'Vera says "before" the beta end, which is still a beta day')
never('lib/onboarding/vera-welcome.ts', /'[^'\n]*Your own Space runs on Crew/, 'the Spaces slide says a Space runs on Crew without the beta rule')
// The Non Profit switch is described by what it does, never as a fourth plan with one price.
never('lib/pricing/pricing-page.ts', /is a switch on the plans for verified nonprofits, \$\{np\.monthly\}/, 'besidePlansLine prices the Non Profit switch like a plan')
never('app/llms.txt/route.ts', /desc: `Three plans: Crew, Business and Collective\. \$\{PLAN_STORY\.lines\}/, 'the /pricing entry repeats the three plans and the lines twice')
for (const f of ['lib/onboarding/vera-welcome.ts', 'lib/onboarding/personas.ts', 'lib/onboarding/steps.ts', 'lib/funnels/next-step.ts', 'lib/personas-core.ts']) {
  never(f, /'Open a free Space'|Hosting is free[.,]|in a free Space'|Open a free Space for|host for free|Host free, with/, 'still promises a free Space or free hosting')
}
never('lib/billing/trial-ending-email.ts', /stays on the free plan/, 'the trial email still names a free plan')
never('lib/ai/vera/create-tools.ts', /one free Space, more on a paid plan/, 'the Vera create rationale still says one free Space')
// A scoped why names what holds the line: canCreateSpace opens the first Space, and newSpaceNeedsCrew (LIVE-2902)
// asks for billed Crew once the beta is over and the rollout switch is on.
must('lib/ai/vera/create-tools.ts', /the first Space is open to every member, and more than one needs a paid Space\. [^']*newSpaceNeedsCrew/, 'the Vera create rationale does not name what canCreateSpace and newSpaceNeedsCrew enforce')

if (bad.length) {
  console.error(`LIVE-2904: ${bad.length} surface(s) still off the three plans:\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2904: the corpora, onboarding, nudges, emails and Vera name the same three plans')
