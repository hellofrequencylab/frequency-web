import { describe, it, expect } from 'vitest'
import { operatorStartHref } from '@/lib/site'
import { SPACE_MANIFEST } from '@/lib/studio/entities/space'
import { SITE_THEMES } from '@/lib/theme/site-style'
import { THEME_LIBRARY } from '@/lib/themes/library'
import { PREVIEW_KITS } from '@/lib/create-space/preview-site'
import { withLookStep, chosenWizardTheme, WIZARD_THEMES, createWizardSteps, parseIntents, parsePlanHint, planWantsBilling, setupFinishFor, suggestModeForIntents, WIZARD_PLANS } from './create-wizard'

describe('parsePlanHint', () => {
  it('reads every plan /pricing sells', () => {
    for (const p of WIZARD_PLANS) expect(parsePlanHint(p)).toBe(p)
  })
  it('falls back to free for unknown, missing or array input', () => {
    expect(parsePlanHint('nope')).toBe('free')
    expect(parsePlanHint(undefined)).toBe('free')
    expect(parsePlanHint(['business', 'x'])).toBe('business')
  })
})

describe('plan landing', () => {
  it('only a paid hint sends the owner to billing', () => {
    expect(planWantsBilling('free')).toBe(false)
    expect(planWantsBilling('collective')).toBe(true)
    expect(setupFinishFor('a', 'business', '/x')).toBe('/spaces/a/settings/billing?plan=business')
    expect(setupFinishFor('a', undefined, '/x')).toBe('/x')
  })
})

describe('createWizardSteps', () => {
  it('reads model and identity off the manifest, between plan and start', () => {
    expect(createWizardSteps(SPACE_MANIFEST).map((s) => s.key)).toEqual(['intents', 'model', 'identity', 'start'])
  })
  it('drops a step the manifest no longer declares', () => {
    const m = { ...SPACE_MANIFEST, sections: SPACE_MANIFEST.sections.filter((s) => s.key !== 'identity') }
    expect(createWizardSteps(m).map((s) => s.key)).toEqual(['intents', 'model', 'start'])
  })
})

describe('the /pricing hand-off', () => {
  it('every link /pricing builds is a plan the wizard reads back', () => {
    for (const p of WIZARD_PLANS) {
      expect(parsePlanHint(new URL(operatorStartHref(p), 'https://x.test').searchParams.get('plan'))).toBe(p)
    }
  })
})

describe('the picks', () => {
  it('keeps only known picks, deduped, in catalog order', () => {
    expect(parseIntents(['events', 'nope', 'bookings', 'events', 7])).toEqual(['bookings', 'events'])
    expect(parseIntents(undefined)).toEqual([])
  })
  it('suggests a setup from the first pick that has one, and donations wins', () => {
    const avail = ['business:appointments', 'business:ticketed', 'nonprofit:donations']
    expect(suggestModeForIntents(['events', 'bookings'], avail)).toBe('business:appointments')
    expect(suggestModeForIntents(['events', 'donations'], avail)).toBe('nonprofit:donations')
    expect(suggestModeForIntents(['community', 'email'], avail)).toBeNull()
    expect(suggestModeForIntents([], avail)).toBeNull()
  })
})

describe('the look step (LIVE-1531)', () => {
  it("sits between the name and the start, as the wizard's own step", () => {
    expect(withLookStep(createWizardSteps(SPACE_MANIFEST)).map((s) => s.key)).toEqual(['intents', 'model', 'identity', 'look', 'start'])
  })
  it('offers every Mega Theme with a pitch, New World first and Designer second (owner 2026-11-04, Pin 11)', () => {
    expect(WIZARD_THEMES.map((t) => t.id)).toEqual(['new-world', 'designer', 'frequency', 'bold', 'wildheart', 'network-kit', 'temple-kit', 'midnight', 'free-human', 'services', 'cyberwitch', 'mindless', 'craftsman', 'travel', 'cowork', 'boutique', 'celestial', 'alloy'].filter((id) => SITE_THEMES.some((t) => t.id === id)))
    for (const t of WIZARD_THEMES) expect(t.hint.length, t.id).toBeGreaterThan(0)
  })
  it('offers exactly the themes the public /themes gallery shows, Honey by its name (LIVE-3096)', () => {
    expect(WIZARD_THEMES.map((t) => t.id).sort()).toEqual(THEME_LIBRARY.map((t) => t.id).sort())
    expect(WIZARD_THEMES.find((t) => t.id === 'free-human')?.label).toBe('Honey')
  })
  it('every builder preview kit has a name and a pitch, never its raw id or an empty hint (LIVE-3096)', () => {
    for (const k of PREVIEW_KITS) {
      expect(k.label, k.id).not.toBe(k.id)
      expect(k.hint.length, k.id).toBeGreaterThan(0)
    }
  })
  it("sends the owner's pick, else the theme a /themes page named, else none", () => {
    expect(chosenWizardTheme('temple-kit', 'midnight')).toBe('temple-kit')
    expect(chosenWizardTheme(null, 'midnight')).toBe('midnight')
    expect(chosenWizardTheme('neon', null)).toBeNull()
  })
})
