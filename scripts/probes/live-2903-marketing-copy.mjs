// LIVE-2903: the rest of the public site names the three plans (owner 2026-12-02, R2 R9 R10 R13). Joining is
// free, a Space comes with Crew (one opened by BETA_ENDS_DAY_LABEL stays free), the line is read when a page
// renders, never frozen at module load, and nothing
// says "hosting is free" or offers "a free Space" as a plan. Non Profit is a switch on Business, never a plan
// of its own in a door's pricing beat or its Product schema. Reads source only; exits 1 with what is missing.
import { readFileSync } from 'node:fs'

const read = (f) => readFileSync(f, 'utf8')
/** The file without its comment lines, so a note about the old copy is not read as the copy. */
const code = (f) =>
  read(f)
    .split('\n')
    .filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l))
    .join('\n')

const bad = []
const need = (cond, msg) => {
  if (!cond) bad.push(msg)
}

// /for doors and their Product schema
const funnel = code('lib/marketing/funnel-config.ts')
need(!/kind: 'free'/.test(funnel), 'a /for door pricing beat still opens on a Free row')
need(!/name: 'Free'/.test(funnel), 'a /for door still names a Free plan')
need(/kind: 'crew', name: 'Crew'/.test(funnel), 'the /for doors have no Crew row')
need(!/No card\. A Space comes with Crew/.test(funnel), 'a /for door still says "No card" under its call to action')
need(!/SPACE_MICROCOPY|microcopy: `/.test(funnel), 'the /for door microcopy is built once at module load, so it keeps the beta line after the beta')
need(/export function doorMicrocopy\([^)]*\)[^{]*\{\s*return microcopy \?\? `Free to join\. \$\{openSpaceLine\(at\)\}`/.test(funnel), 'doorMicrocopy does not read openSpaceLine at render')
// The niche door's closer is the one paid step now (LIVE-2801's strip-down), so only its hero carries microcopy.
need(/doorMicrocopy\(hero\.microcopy\)/.test(code('components/frequency/site/pages/funnel/niche/niche-door.tsx')), 'the niche door does not render its hero microcopy through doorMicrocopy')
const fs = code('components/marketing/funnel/funnel-sections.tsx')
need(/doorMicrocopy\(hero\.microcopy\)/.test(fs) && /doorMicrocopy\(finalCta\.microcopy\)/.test(fs), 'the funnel sections do not render the door microcopy through doorMicrocopy')
const dates = code('lib/core/launch-dates.ts')
need(/Open it by \$\{BETA_ENDS_DAY_LABEL\} and it stays free\./.test(dates), 'openSpaceLine does not say a Space opened during the beta stays free')
need(!/Free through \$\{BETA_ENDS_DAY_LABEL\}/.test(dates), 'openSpaceLine still reads as billing starting after the beta')
need(!/Non Profit plan/.test(funnel), 'a /for door still calls Non Profit a plan')
need(!/hosting is free|A free Space|host free/i.test(funnel), 'a /for door still says hosting is free or offers a free Space')
const sections = code('components/marketing/funnel/funnel-sections.tsx')
need(/kind === 'crew'/.test(sections), 'the door price row does not read the Crew floor')
need(/crewPriceLabel\(\)/.test(sections) && !/PLACEHOLDER_MEMBER_PRICE_CENTS/.test(sections), 'the door Crew row formats the floor itself instead of reading crewPriceLabel()')
need(/config\.nonprofit \? input\.catalog\.nonprofit_seat : input\.catalog\.business_base/.test(code('app/for/[niche]/page.tsx')), 'a nonprofit door Product Offer does not carry the Non Profit price the page shows')
need(!/'Non Profit' : 'Business'/.test(code('app/for/[niche]/page.tsx')), 'the /for Product schema still publishes Non Profit as a plan')

// menus and /features
const nav = code('lib/frequency/site-nav.ts')
need(!/Host free\./.test(nav), 'the Spaces menu foot still says Host free')
need(!/Free, Business, Collective, Network/.test(nav), 'the Pricing search hint still lists the old ladder')
const features = code('components/frequency/site/pages/features/features-data.ts')
need(!/tier: 'Free'/.test(features), '/features still tags Space tools Free')
for (const id of ['f-programs-s', 'f-email', 'f-firsttimers']) {
  need(new RegExp(`id: '${id}'[^\\n]*tier: 'Crew'`).test(features), `/features does not put ${id} in Crew`)
}

// create-a-space, launch-your-website, email-marketing and their studios
const cs = 'components/frequency/site/pages/create-space/'
const fb = 'components/frequency/site/pages/feature-builder/'
need(!/free plan, with no card|No card, no trial clock|No card, and it stays/.test(code(`${cs}create-space-sections.tsx`)), '/create-a-space still promises a free plan with no card')
const csSections = code(`${cs}create-space-sections.tsx`)
need(/const faq = \(\) =>/.test(csSections) && /faq\(\)\.map/.test(csSections), '/create-a-space builds its cost answer at module load')
need(!/Free, no card\./.test(code(`${cs}create-space-studio.tsx`)), 'the Space builder still says Free, no card')
need(!/No password, no card/.test(code(`${cs}create-space-claim.tsx`)), 'the Space claim still says no card')
for (const f of ['create-a-space.tsx', 'email-marketing.tsx', 'launch-your-website.tsx', 'email-marketing-studio.tsx', 'create-a-space-studio.tsx', 'launch-your-website-studio.tsx']) {
  const s = code(fb + f)
  need(!/January 31/.test(s), `${f} types the beta end date instead of reading BETA_ENDS_DAY_LABEL`)
  need(!/\b2 emails a month/.test(s), `${f} types the email allowance instead of reading the meter`)
  need(!/A free Space|Free Spaces|Free to start, no card|goes live free/.test(s), `${f} still offers a free Space or a free website`)
}
for (const f of ['create-a-space.tsx', 'email-marketing.tsx', 'launch-your-website.tsx']) {
  const s = code(fb + f)
  need(/const faq = \(\): readonly FaqItem\[\] =>/.test(s) && /items=\{faq\(\)\}/.test(s), `${f} builds its cost answer at module load`)
}
need(!/>Free\. No card\.</.test(code(`${fb}feature-studio.tsx`)), 'the feature builder still says Free. No card. on every builder')

// SEO descriptions
const seo = code('lib/seo/frequency-pages.ts')
need(!/Create a free Space|Launch a free website|Free Spaces|goes live free/.test(seo), 'an SEO description still offers a free Space or a free website')

// /spaces, /vs, discover, home, theme kits
const P = 'components/frequency/site/pages/'
need(!/It’s free\./.test(code(`${P}spaces/frequency-spaces.tsx`)), '/spaces still closes on "It’s free."')
need(/PLAN_STORY\.crewSpace/.test(code(`${P}spaces/frequency-spaces.tsx`)), 'the /spaces cost answer does not read PLAN_STORY.crewSpace')
for (const f of ['funnel/frequency-compare.tsx', 'discover/spaces.tsx', 'funnel/host-form.tsx', 'themes/frequency-theme-kit.tsx', 'home/frequency-home.tsx']) {
  need(!/Hosting is free|hosting is free|Space hosting is free|Free to host\.|Open a Space for free/.test(code(P + f)), `${f} still says hosting is free`)
}
need(!/Hosting is free/.test(code('lib/marketing/comparisons.ts')), 'the /vs FAQ data still says Hosting is free')
const qa = code('lib/marketing/quick-answers.ts')
need(!/open a Space for free|a free Space takes/.test(qa), 'the home quick answers still open a Space for free')
need(!/January 31, 2027/.test(qa), 'the home quick answers type the beta end date')

// page-editor templates (the pricing template is left for its own row, with its visual baselines) and DAWN defaults
for (const t of ['spaces', 'about', 'how-to-build-community', 'how-to-start-a-circle', 'what-is-frequency', 'home']) {
  const s = code(`lib/page-editor/templates/${t}.ts`)
  need(!/hosting is free|host free|hosts free|a free Space|One free Space|Hosting a Space is free/i.test(s), `the ${t} template still says hosting is free or offers a free Space`)
}
const wif = code('lib/page-editor/templates/what-is-frequency.ts')
need(!/Member is free|name: 'Member'|and so is hosting/.test(wif), 'what-is-frequency still sells Member as a plan or says hosting is free')
need(!/SPACE_PLAN_LABEL\.nonprofit/.test(wif) && /NONPROFIT_SWITCH/.test(wif), 'what-is-frequency still lists Non Profit as a plan rather than a switch on Business')
need(/Crew is \$\{CREW_NOTE\.fromLabel\} a month/.test(wif), 'the what-is-frequency ladder does not lead with Crew')
need(!/Hosting is free/.test(code('components/page-editor/blocks/dawn.tsx')), 'a DAWN block default still says Hosting is free')

if (bad.length) {
  console.error(`LIVE-2903: ${bad.length} gap(s):\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log('LIVE-2903: the public site says free to join and open a Space with Crew, and names the three plans.')
