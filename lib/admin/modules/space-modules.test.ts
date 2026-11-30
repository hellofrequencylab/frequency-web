import { describe, it, expect } from 'vitest'
import {
  SPACE_MODULES,
  spaceModuleById,
  isFeatureEnabled,
  isModuleEnabled,
  spaceModuleManifest,
  isModuleHideable,
  isModuleAdvanced,
  UNHIDEABLE_MODULE_IDS,
  SPACE_MODULE_FAMILY_ORDER,
  SPACE_MODULE_FAMILY_LABEL,
  SPACE_MODULE_BOX_IDS,
  spaceModuleChildren,
} from './space-modules'
import { SPACE_FUNCTIONS, type SpaceFunctionKey } from '@/lib/spaces/functions'
import { peopleCatalogNote } from '@/lib/spaces/people-catalog-note'

import { reachCatalogNote } from '@/lib/spaces/reach-catalog-note'

import { emailCatalogNote } from '@/lib/spaces/email-catalog-note'

// ADR-543 (docs/MODULAR-MENU.md P0): the universal SPACE module catalog + manifest.

describe('SPACE_MODULES catalog', () => {
  it('has unique ids and a monotonic order', () => {
    const ids = SPACE_MODULES.map((m) => m.id)
    expect(new Set(ids).size).toBe(ids.length)
    const orders = SPACE_MODULES.map((m) => m.order)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
  })

  it('covers every space SERVICE function with at least one module (profile is the shell)', () => {
    const featured = new Set(
      SPACE_MODULES.filter((m) => m.gate.kind === 'feature').map((m) => (m.gate as { fn: SpaceFunctionKey }).fn),
    )
    for (const fn of SPACE_FUNCTIONS.map((f) => f.key)) {
      if (fn === 'profile') continue // the shell (Identity & Branding / Info & Connect) covers profile
      expect(featured, `no module gates on function ${fn}`).toContain(fn)
    }
  })

  // ADR-846 REVERSES the ADR-544b split: the commerce services keep their own rows (own gate, own
  // panel, own anchored section) but are TOOLS inside the one "Offerings and money" box again. It was
  // six until LIVE-226 retired Enrollment, Tickets and Check in with their function keys.
  it('keeps each commerce service a real module, owned by the Offerings and money box', () => {
    for (const id of ['space.booking', 'space.memberships', 'space.donations']) {
      const m = spaceModuleById(id)
      expect(m, `${id} should still be its own module`).not.toBeNull()
      expect(m!.parent, `${id} belongs to the Offerings and money box`).toBe('space.offerings')
    }
    // Shop is a TOOL inside Money (ADR-1432). The 3-tab console stays its deep link.
    expect(spaceModuleById('space.services')!.parent).toBe('space.offerings')
    const offerings = spaceModuleById('space.offerings')
    expect(offerings, 'the Offerings and money box exists again').not.toBeNull()
    expect(offerings!.deepLink?.('demo')).toBe('/spaces/demo/settings/offerings')
  })

  it('keeps the shell modules always-on and every service feature-gated + toggleable', () => {
    for (const m of SPACE_MODULES) {
      if (m.gate.kind === 'feature') {
        expect(m.featureKey, `${m.id} feature module should carry a featureKey`).toBe(m.gate.fn)
      }
    }
    // The shell areas that can never be turned off:
    for (const id of ['space.basics', 'space.layout', 'space.danger']) {
      expect(spaceModuleById(id)?.gate.kind).toBe('always')
    }
  })

  it('gives every module a deep-editing route except Danger (inline delete)', () => {
    for (const m of SPACE_MODULES) {
      if (m.id === 'space.danger') continue
      expect(typeof m.deepLink, `${m.id} needs a deepLink`).toBe('function')
      expect(m.deepLink?.('demo')).toMatch(/^\/spaces\/demo\//)
    }
  })
})

describe('feature gating', () => {
  it('is default-ON (a feature is enabled unless explicitly false)', () => {
    expect(isFeatureEnabled(undefined, 'crm')).toBe(true)
    expect(isFeatureEnabled({}, 'crm')).toBe(true)
    expect(isFeatureEnabled({ crm: true }, 'crm')).toBe(true)
    expect(isFeatureEnabled({ crm: false }, 'crm')).toBe(false)
  })

  it('isModuleEnabled: shell always, service follows its feature', () => {
    const crm = spaceModuleById('space.crm')!
    const page = spaceModuleById('space.layout')!
    expect(isModuleEnabled(page, { crm: false })).toBe(true) // shell
    expect(isModuleEnabled(crm, {})).toBe(true)
    expect(isModuleEnabled(crm, { crm: false })).toBe(false)
  })
})

describe('spaceModuleManifest', () => {
  it('returns the full catalog (order-sorted) with default entitlements', () => {
    const manifest = spaceModuleManifest({})
    expect(manifest).toHaveLength(SPACE_MODULES.length)
    const orders = manifest.map((m) => m.order)
    expect([...orders].sort((a, b) => a - b)).toEqual(orders)
  })

  it('drops modules whose feature is turned off', () => {
    const manifest = spaceModuleManifest({ crm: false, availability: false })
    const ids = manifest.map((m) => m.id)
    expect(ids).not.toContain('space.crm')
    expect(ids).not.toContain('space.booking')
    expect(ids).toContain('space.people') // members still on
    expect(ids).toContain('space.layout') // shell still on
  })

  it('drops hidden modules and honors the owner order', () => {
    const manifest = spaceModuleManifest({}, { hidden: ['space.danger'], order: ['space.crm', 'space.people'] })
    const ids = manifest.map((m) => m.id)
    expect(ids).not.toContain('space.danger')
    expect(ids[0]).toBe('space.crm')
    expect(ids[1]).toBe('space.people')
    // unlisted modules keep catalog order after the explicit ones
    expect(ids.slice(2)).toEqual([...ids.slice(2)].sort((a, b) => spaceModuleById(a)!.order - spaceModuleById(b)!.order))
  })

  it('a disabled QR feature drops the QR codes and insights box', () => {
    const ids = spaceModuleManifest({ qr: false }).map((m) => m.id)
    expect(ids).not.toContain('space.reach')
    // ADR-846 retired the second `space.insights` row onto the same page; the box absorbed it.
    expect(ids).not.toContain('space.insights')
  })
})

// ADR-796: progressive disclosure — advanced modules are collapsed out of the primary menu until activated.
describe('advanced modules (progressive disclosure)', () => {
  it('isModuleAdvanced is true for a deeper tool, false for an essential and never for a shell/Danger', () => {
    const advanced = spaceModuleById('space.automation')!
    const essential = spaceModuleById('space.crm')!
    expect(isModuleAdvanced(advanced)).toBe(true)
    expect(isModuleAdvanced(essential)).toBe(false)
    expect(isModuleAdvanced(spaceModuleById('space.basics')!)).toBe(false) // shell
    expect(isModuleAdvanced(spaceModuleById('space.danger')!)).toBe(false) // Danger
  })

  it('with NO activated opt (undefined), advanced modules are NOT collapsed — the full catalog (drift parity)', () => {
    const ids = spaceModuleManifest({}).map((m) => m.id)
    expect(ids).toContain('space.automation')
    expect(ids).toContain('space.airwaves')
    expect(ids).toHaveLength(SPACE_MODULES.length)
  })

  it('with an activated list supplied, advanced modules are OFF unless listed; essentials always show', () => {
    const ids = spaceModuleManifest({}, { activated: [] }).map((m) => m.id)
    expect(ids).not.toContain('space.automation') // advanced, not activated
    expect(ids).not.toContain('space.airwaves') // advanced, not activated
    expect(ids).toContain('space.crm') // essential, always up front
    expect(ids).toContain('space.booking') // essential
    expect(ids).toContain('space.basics') // shell, always
  })

  it('activating an advanced module surfaces it while the others stay collapsed', () => {
    const ids = spaceModuleManifest({}, { activated: ['space.automation'] }).map((m) => m.id)
    expect(ids).toContain('space.automation') // activated → shown
    expect(ids).not.toContain('space.airwaves') // still collapsed
  })
})

// ADR-546 (docs/MODULAR-MENU.md P3): the hide/family metadata. (The "Page Tools" / space.modules rail
// entry was removed — item 7 — so it is no longer part of the catalog.)
describe('hide/family metadata', () => {
  it('has no space.modules rail entry (removed, item 7)', () => {
    expect(spaceModuleById('space.modules')).toBeNull()
  })

  it('protects the shell config surfaces and Danger from hiding', () => {
    for (const id of ['space.basics', 'space.layout', 'space.danger']) {
      expect(isModuleHideable(id), `${id} must be unhideable`).toBe(false)
      expect(UNHIDEABLE_MODULE_IDS).toContain(id)
    }
  })

  it('lets every SERVICE module be hidden', () => {
    for (const m of SPACE_MODULES) {
      if (m.gate.kind === 'feature') expect(isModuleHideable(m.id), `${m.id} should be hideable`).toBe(true)
    }
  })

  it('gives every family a display order slot and a label', () => {
    for (const m of SPACE_MODULES) {
      expect(SPACE_MODULE_FAMILY_ORDER).toContain(m.family)
      expect(SPACE_MODULE_FAMILY_LABEL[m.family]).toBeTruthy()
    }
  })
})

// ADR-546b (docs/MODULAR-MENU.md P3b): the RAIL presentation fields the manifest now carries, so the
// standardized rail can render from SPACE_MODULES with its shipped band + bank layout byte-identical.
describe('rail presentation metadata (priority + placement)', () => {
  it('gives every module a numeric rail priority (within-band order)', () => {
    for (const m of SPACE_MODULES) {
      expect(typeof m.priority, `${m.id} needs a rail priority`).toBe('number')
    }
  })

  it('banks exactly the back-office reach + growth destinations (QR and insights · Email · Plan and billing)', () => {
    // Insights left the catalog with ADR-846 (it was a second row onto the QR page). The rail bank keeps
    // its own fixed Insights quick-link straight to /settings/qr#scans (lib/admin/rail-bank.ts).
    const banked = SPACE_MODULES.filter((m) => m.placement === 'bank').map((m) => m.id).sort()
    expect(banked).toEqual(['space.billing', 'space.comms', 'space.reach'].sort())
  })

  it('never banks Danger (destructive is never a bottom-bank quick-link)', () => {
    expect(spaceModuleById('space.danger')!.placement ?? 'inline').toBe('inline')
  })
})

// ADR-782: the console consolidation (Profile & Settings collapse + parent-nesting + access badges).
describe('console consolidation metadata (ADR-782)', () => {
  it('collapsed the three duplicate basics cards into one space.basics', () => {
    expect(spaceModuleById('space.branding')).toBeNull()
    expect(spaceModuleById('space.settings')).toBeNull()
    const basics = spaceModuleById('space.basics')!
    expect(basics.label).toBe('Your page')
    // The one settings door (ADR-1336): the hub's Profile & Settings tab, not a standalone editor page.
    expect(basics.deepLink?.('demo')).toBe('/spaces/demo/manage?section=settings')
  })

  it('every access badge is one of included / freemium / premium', () => {
    for (const m of SPACE_MODULES) {
      if (m.access !== undefined) expect(['included', 'freemium', 'premium']).toContain(m.access)
    }
  })

  it('every `parent` points to a real, panel-or-linkable module (no dangling nest)', () => {
    for (const m of SPACE_MODULES) {
      if (!m.parent) continue
      const parent = spaceModuleById(m.parent)
      expect(parent, `${m.id} nests under a missing parent ${m.parent}`).not.toBeNull()
      expect(parent!.parent, `${m.id} parent ${m.parent} is itself nested (no two-level nesting)`).toBeUndefined()
    }
  })

  it('nests the CRM cluster under Your people and the email trio under Reach', () => {
    for (const id of [
      'space.crm',
      'space.conversations',
      'space.automation',
      'space.leads',
      'space.doors',
      'space.shared',
    ]) {
      expect(spaceModuleById(id)!.parent).toBe('space.people')
    }
    for (const id of ['space.comms', 'space.marketing', 'space.emailstyle']) {
      expect(spaceModuleById(id)!.parent).toBe('space.reach')
    }
  })
})

// ADR-1432 / LIVE-246: five boxes. CORE-MODEL §5.4. The count is derived (`filter((m) => !m.parent)`),
// so this list is the record of the fold, edited WITH the ADR that authorises it.
describe('the five boxes (ADR-1432)', () => {
  it('has exactly five top-level boxes, in catalog order', () => {
    expect(SPACE_MODULE_BOX_IDS).toEqual([
      'space.basics', // 1 Your page
      'space.people', // 2 Your people
      'space.offerings', // 4 Money (catalog order puts it before Gather)
      'space.content', // 3 Gather
      'space.reach', // 5 Reach
    ])
    expect(SPACE_MODULE_BOX_IDS).toHaveLength(5)
  })

  it('gives every non-box row a box that owns it, one level deep, with no orphan', () => {
    const boxes = new Set(SPACE_MODULE_BOX_IDS)
    for (const m of SPACE_MODULES) {
      if (boxes.has(m.id)) continue
      expect(m.parent, `${m.id} is neither a box nor owned by one`).toBeTruthy()
      expect(boxes.has(m.parent!), `${m.id} nests under ${m.parent}, which is not a box`).toBe(true)
    }
  })

  it('files each absorbed tool under the box the consolidation assigned it', () => {
    const expected: Record<string, string> = {
      'space.layout': 'space.basics',
      'space.reviews': 'space.basics',
      'space.billing': 'space.basics',
      'space.chapters': 'space.basics',
      'space.collaborators': 'space.people',
      'space.crm': 'space.people',
      'space.conversations': 'space.people',
      'space.leads': 'space.people',
      'space.doors': 'space.people',
      'space.shared': 'space.people',
      'space.automation': 'space.people',
      'space.booking': 'space.offerings',
      'space.memberships': 'space.offerings',
      'space.donations': 'space.offerings',
      'space.payments': 'space.offerings',
      'space.services': 'space.offerings',
      'space.scanners': 'space.offerings',
      'space.calendar': 'space.content',
      'space.practices': 'space.content',
      'space.journeys': 'space.content',
      'space.circles': 'space.content',
      'space.program': 'space.content',
      'space.airwaves': 'space.content',
      'space.loom': 'space.content',
      'space.reachreceipt': 'space.reach',
      'space.listings': 'space.reach',
      'space.comms': 'space.reach',
      'space.marketing': 'space.reach',
      'space.emailstyle': 'space.reach',
    }
    for (const [id, parent] of Object.entries(expected)) {
      expect(spaceModuleById(id)?.parent, `${id} belongs to ${parent}`).toBe(parent)
    }
    // Every box keeps its tools reachable: each child resolves a real deep-editing route of its own.
    for (const id of Object.keys(expected)) {
      expect(spaceModuleById(id)!.deepLink?.('demo')).toMatch(/^\/spaces\/demo\//)
    }
  })

  it('retires a row whose destination duplicated something the product already had', () => {
    // Scans and insights duplicated its own box.
    expect(spaceModuleById('space.insights')).toBeNull()
    // Enrollment, Tickets and Check in each duplicated a tool that already existed (LIVE-226): a
    // Journey plus the Memberships roster, and the event ticket + door flows.
    expect(spaceModuleById('space.enroll')).toBeNull()
    expect(spaceModuleById('space.tickets')).toBeNull()
    expect(spaceModuleById('space.checkin')).toBeNull()
    // The box it folded into now says so, and still opens the page that carries the scans readout.
    const reach = spaceModuleById('space.reach')!
    expect(reach.label).toBe('Reach')
    expect(reach.deepLink?.('demo')).toBe('/spaces/demo/settings/qr')
  })

  it('gives each box a real child set (spaceModuleChildren)', () => {
    expect(spaceModuleChildren('space.offerings').map((m) => m.id)).toEqual([
      'space.booking',
      'space.memberships',
      'space.donations',
      'space.payments',
      'space.services',
      'space.scanners',
    ])
    expect(spaceModuleChildren('space.reach').map((m) => m.id)).toEqual([
      'space.reachreceipt',
      'space.listings',
      'space.comms',
      'space.marketing',
      'space.emailstyle',
    ])
    expect(spaceModuleChildren('space.content').map((m) => m.id)).toEqual([
      'space.calendar',
      'space.practices',
      'space.journeys',
      'space.circles',
      'space.wall',
      'space.program',
      'space.leadership',
      'space.airwaves',
      'space.loom',
    ])
    expect(spaceModuleChildren('space.basics').map((m) => m.id)).toEqual([
      'space.layout',
      'space.coach',
      'space.reviews',
      'space.billing',
      'space.chapters',
      'space.danger',
    ])
  })
})

// ADR-784: the access badges corrected to match the real code caps (feature-meters.ts), + the free-cap
// sublabel (freeNote) that makes the upgrade lever legible.
describe('access badges match the real free-tier caps (ADR-784)', () => {
  it('badges the metered offerings Freemium (they are capped on free, not fully Included)', () => {
    for (const id of ['space.booking', 'space.memberships']) {
      expect(spaceModuleById(id)!.access, `${id} is capped on free`).toBe('freemium')
    }
  })

  it('badges Team Freemium (1 seat free, then paid per seat)', () => {
    expect(spaceModuleById('space.people')!.access).toBe('freemium')
  })

  it('names Business seats from the meter, never Collective (LIVE-435)', () => {
    const note = spaceModuleById('space.people')!.freeNote
    expect(note).toBe(peopleCatalogNote())
    expect(note).not.toMatch(/Collective/)
    expect(note).toContain('Business')
  })

  it('names Business QR codes from the meter, never Collective (LIVE-440)', () => {
    const note = spaceModuleById('space.reach')!.freeNote
    expect(note).toBe(reachCatalogNote())
    expect(note).not.toMatch(/Collective/)
    expect(note).toContain('Business')
  })

  it('names Business email sends from the meter, never Collective (LIVE-437)', () => {
    const note = spaceModuleById('space.comms')!.freeNote
    expect(note).toBe(emailCatalogNote())
    expect(note).not.toMatch(/Collective/)
    expect(note).toContain('Business')
  })

  it('badges Practices Included (no cap constant backs a freemium claim)', () => {
    expect(spaceModuleById('space.practices')!.access).toBe('included')
  })

  it('gives every Freemium / Premium card a freeNote lever (except email/qr children that ride a parent)', () => {
    const childRides = new Set(['space.marketing', 'space.emailstyle', 'space.leads', 'space.doors', 'space.shared', 'space.insights'])
    for (const m of SPACE_MODULES) {
      if ((m.access === 'freemium' || m.access === 'premium') && !childRides.has(m.id)) {
        expect(m.freeNote, `${m.id} needs a freeNote lever`).toBeTruthy()
      }
    }
  })

  it('names Program as a Business feature, never Collective (LIVE-434)', () => {
    expect(spaceModuleById('space.program')!.freeNote).toBe('Included with Business')
    expect(spaceModuleById('space.program')!.freeNote).not.toMatch(/Collective/)
  })
})
