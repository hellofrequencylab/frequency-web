import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'node:fs'
import path from 'node:path'

// THE APPROVED CALL-TO-ACTION SET (ADR-1197, owner ruling 2026-09-04).
//
// The 2026-09-03 audit counted FIVE labels for one entrance: "Start a Circle" on most marketing
// pages, "Join the beta" hardcoded on the home page, "Start free" on the /for/<niche> doors, "Join
// free" / "Join Crew" / "Start a Space" on /pricing, and "Come in" at /join itself. It was wrong:
// this guard found two more on its first run — "Find your way in" on /about and "Follow the build"
// on /the-lab — so it was SEVEN. None of them disagreed with a rule, because there was no rule,
// only a default constant any page could override and three more declared elsewhere. A count made
// by reading is a lower bound; a count made by a guard is the number.
//
// The rule now is three verbs, each named for the reader it addresses (owner ruling 2026-10-14, which
// re-worded the 2026-09-04 pair), and this file is what makes it a rule rather than an intention:
//   PEOPLE    "Find your Circle" -> /join   the guides, /discover, the-community, about
//   HOSTS     "Start a Circle"   -> /join   the host guides (owner 2026-12-11, was "Host a Circle")
//   SPACES    "Open your Space"  -> /join   /pricing, /spaces, the /for/<niche> doors
//
// `/join` keeps its own arrival word ("Come in") and is not a call to action: it is the door, and
// the visitor is already through it. In-app member surfaces are out of scope entirely.

import {
  BETA_CTA_LABEL,
  BETA_CTA_HREF,
  OPERATOR_CTA_LABEL,
  OPERATOR_CTA_HREF,
  HOST_CTA_LABEL,
  APPROVED_CTA_LABELS,
  BETA_CTA_SECONDARY_LABEL,
  CTA_LABEL_COMPACT,
  PAID_STEP_CTA_LABELS,
  PAID_STEP_HREF,
} from './site'
import { FUNNEL_CTA_LABEL } from './marketing/funnel-config'

const TEMPLATES_DIR = path.join(process.cwd(), 'lib/page-editor/templates')

/** Every marketing page template, which is where the shipped CTA labels live. */
function templateFiles(): string[] {
  return readdirSync(TEMPLATES_DIR)
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => path.join(TEMPLATES_DIR, f))
}

/** Strip comments so an ADR note QUOTING a retired label does not read as the label. */
function strip(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

describe('the approved CTA set', () => {
  it('is exactly three verbs, one per reader, worded as the owner ruled (2026-10-14)', () => {
    expect(APPROVED_CTA_LABELS).toEqual([BETA_CTA_LABEL, HOST_CTA_LABEL, OPERATOR_CTA_LABEL])
    expect([...APPROVED_CTA_LABELS]).toEqual(['Find your Circle', 'Start a Circle', 'Open your Space'])
    expect(new Set(APPROVED_CTA_LABELS).size).toBe(3)
    for (const label of APPROVED_CTA_LABELS) expect(label.trim().length).toBeGreaterThan(0)
  })

  it('the niche funnel doors derive their label rather than declaring a third', () => {
    // This constant used to be an independent literal 'Start free' living beside the site default.
    expect(FUNNEL_CTA_LABEL).toBe(OPERATOR_CTA_LABEL)
  })

  it('no CTA label is an em dash or carries one (CONTENT-VOICE §10)', () => {
    for (const label of [...APPROVED_CTA_LABELS, BETA_CTA_SECONDARY_LABEL]) {
      expect(label.includes('—')).toBe(false)
      expect(label.includes('–')).toBe(false)
    }
  })

  it('the secondary path does not diminish the reader who takes it', () => {
    // It read "or just join as a member" under every primary on the site, including the guides whose
    // readers had searched for help making friends. The word `just` is the whole finding.
    expect(/\bjust\b/i.test(BETA_CTA_SECONDARY_LABEL)).toBe(false)
  })

  it('NO retired CTA label ships in any marketing template', () => {
    // The five the audit found, minus the ones that survive as the approved set. `Start a Circle` came back
    // as the host verb (owner 2026-12-11, LIVE-3640), so it is approved, not retired. Label positions only.
    const retired = ['Join the beta', 'Join the Beta', 'Find your people', 'Join free']
    const offenders: string[] = []
    for (const file of templateFiles()) {
      const src = strip(readFileSync(file, 'utf8'))
      for (const label of retired) {
        const asCta = new RegExp(`cta(Primary|Secondary)?Label:\\s*['"\`]${label}['"\`]`, 'i')
        if (asCta.test(src)) offenders.push(`${path.basename(file)} -> ${label}`)
      }
    }
    expect(offenders).toEqual([])
  })

  // ONE named exception, and it is not an acquisition CTA at all. /the-lab sells a physical space
  // planned for 2028 and its own hero says "Nothing here is bookable"; its primary asks you to
  // FOLLOW a build, pointing at /subscribe. Putting "Find your Circle" there would promise a room
  // that does not exist. Named here rather than allowed silently, and scoped to the one file, so a
  // second page cannot quietly inherit the exemption.
  const NOT_ACQUISITION = new Map([['the-lab.ts', 'Follow the build']])

  it('every literal CTA label in a marketing template is one of the approved set', () => {
    // A template may compute a label or take one from its spec; this catches the hardcoded case,
    // which is how five of the seven original labels got there. The guard found two the audit had
    // missed on its first run: about.ts and the-lab.ts.
    const approved = new Set<string>([...APPROVED_CTA_LABELS, 'Come in', ''])
    // The paid step (owner ruling 2026-12-02): a closer's one paid ask. Accepted only when the very next
    // prop sends it to /pricing, so it cannot become a fourth sign-up verb.
    const paid = new Set<string>(PAID_STEP_CTA_LABELS)
    const offenders: string[] = []
    for (const file of templateFiles()) {
      const src = strip(readFileSync(file, 'utf8'))
      const base = path.basename(file)
      for (const m of src.matchAll(/ctaPrimaryLabel:\s*['"`]([^'"`]*)['"`]/g)) {
        if (approved.has(m[1])) continue
        const next = src.slice((m.index ?? 0) + m[0].length).match(/^,\s*ctaPrimaryHref:\s*'([^']*)'/)
        if (paid.has(m[1]) && next?.[1] === PAID_STEP_HREF) continue
        if (NOT_ACQUISITION.get(base) === m[1]) continue
        offenders.push(`${base} -> "${m[1]}"`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('NO page\'s primary CTA links to the page it sits on', () => {
    // The defect this caught, in development: pointing the operator verb at /pricing made the
    // primary CTA on /pricing link to /pricing, on both the hero and the close. A self-link is a
    // dead end wearing the most prominent control on the page. Both verbs route to /join now:
    // signup is signup, and what differs is the WORD, because the word is what tells a reader the
    // page was written for them.
    //
    // ⚠️ THIS SCAN SEES LITERALS ONLY. A template that writes `ctaPrimaryHref: OPERATOR_CTA_HREF`
    // is invisible to it, which is every operator page — so this assertion did NOT catch the
    // original defect; the one below it did, by pinning both verbs to one door. Verified by
    // restoring the bug: only "both approved verbs route to the same door" went red. Kept because
    // it covers the other half, a hand-written href, and named as half so nobody trusts it as whole.
    const offenders: string[] = []
    for (const file of templateFiles()) {
      const slug = path.basename(file, '.ts')
      const src = strip(readFileSync(file, 'utf8'))
      for (const m of src.matchAll(/ctaPrimaryHref:\s*'([^']*)'/g)) {
        if (m[1] === `/${slug}`) offenders.push(`${slug}.ts -> ${m[1]}`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('the Spaces verb opens Create a Space, not the member sign-up (owner 2026-10-22), and no verb self-links', () => {
    expect(OPERATOR_CTA_HREF).toBe('/spaces/new')
    expect(OPERATOR_CTA_HREF).not.toBe(BETA_CTA_HREF)
    expect(BETA_CTA_HREF.startsWith('/')).toBe(true)
  })

  it('the compact header form is genuinely shorter than both approved verbs', () => {
    // It exists to buy back header width, so a compact label that is not shorter is a bug that
    // would reintroduce the overflow it was added to fix (ADR-1197). Measured against BOTH verbs
    // because the header is global chrome and can carry either.
    for (const label of APPROVED_CTA_LABELS) {
      expect({ compact: CTA_LABEL_COMPACT.length, than: label, len: label.length }).toEqual({
        compact: CTA_LABEL_COMPACT.length,
        than: label,
        len: label.length,
      })
      expect(CTA_LABEL_COMPACT.length).toBeLessThan(label.length)
    }
  })

  it('the compact form is a rendering accommodation, not a third approved label', () => {
    // It must NOT join the approved set: the set is the two audience verbs, and the header's
    // narrow form is deliberately audience-neutral because the header rides both kinds of page.
    expect(APPROVED_CTA_LABELS as readonly string[]).not.toContain(CTA_LABEL_COMPACT)
    // And it lives only in the two public HEADERS, so it cannot leak into a page hero. Both are
    // named: the compact form first shipped in marketing-header.tsx alone, which is not the
    // component /discover renders, so the overflow it was written to fix did not move (ADR-1197).
    for (const rel of ['components/layout/marketing-header.tsx', 'components/layout/user-menu.tsx']) {
      expect({ file: rel, uses: readFileSync(path.join(process.cwd(), rel), 'utf8').includes('CTA_LABEL_COMPACT') })
        .toEqual({ file: rel, uses: true })
    }
    for (const file of templateFiles()) {
      expect(strip(readFileSync(file, 'utf8'))).not.toContain('CTA_LABEL_COMPACT')
    }
  })

  it('the one exception is still the one exception', () => {
    // A ratchet on the exemption itself: it may shrink, never grow, without someone editing this.
    expect([...NOT_ACQUISITION.keys()]).toEqual(['the-lab.ts'])
    const lab = readFileSync(path.join(TEMPLATES_DIR, 'the-lab.ts'), 'utf8')
    expect(lab.includes("ctaPrimaryHref: '/subscribe'")).toBe(true)
  })
})
