import { describe, expect, it } from 'vitest'
import { siteFunction, siteSectionFunction, sectionVariant, type SiteHas, type SiteHasRows } from '@/lib/sites/site-functions'
import { MEGA_NICHES } from '@/lib/theme/mega-theme'
import { applyKit, cutKitToSpace } from './apply'
import * as registry from './registry'
import { FREE_HUMAN_PROFILE_KIT_INDEX } from './free-human-profile-index'
import type { SiteKit } from './types'

// LIVE-4934: every theme's starter pages are built from the Space's features. A kit applied to a Space leaves out each
// section whose function needs rows the Space does not have, keeps the rest, and leaves the kit untouched when it has them.

const HAS: readonly SiteHas[] = ['events', 'products', 'plans', 'posts', 'team', 'groups', 'booking', 'programs', 'depositTier', 'eventQuestions', 'checkin', 'giftCards']
const NONE: SiteHasRows = Object.fromEntries(HAS.map((h) => [h, false]))
const ALL: SiteHasRows = Object.fromEntries(HAS.map((h) => [h, true]))

function kitIds(): string[] {
  const ids = new Set<string>()
  for (const list of Object.values(registry)) if (Array.isArray(list)) for (const s of list as { id?: string }[]) if (s.id) ids.add(s.id)
  for (const s of FREE_HUMAN_PROFILE_KIT_INDEX) ids.add(s.id)
  for (const n of MEGA_NICHES) { ids.add(`temple-kit-${n}`); ids.add(`network-kit-${n}`) }
  for (const k of registry.CYBERWITCH_KIT_INDEX) ids.add(`cyberwitch-${k.kit}`)
  for (const k of registry.MINDLESS_KIT_INDEX) ids.add(`mindless-${k.kit}`)
  for (const k of registry.NEW_WORLD_KIT_INDEX) ids.add(`new-world-${k.niche}`)
  for (const id of ['aiden-tyack-general', 'aiden-tyack-site', 'craftsman-general', 'jack-up-the-vibe-site', 'shear-site', 'boutique-site', 'boutique-general', 'travel-general', 'cowork-general', 'celestial-general', 'alloy-general', 'wildheart-coaches']) ids.add(id)
  return [...ids].sort()
}

const needsOf = (b: { type: string; props?: Record<string, unknown> }) => {
  const fn = siteSectionFunction(b.type, sectionVariant(b))
  return fn ? (siteFunction(fn)?.needs ?? null) : null
}

describe('every kit reads the site function map', async () => {
  const kits = (await Promise.all(kitIds().map((id) => registry.loadKit(id)))).filter((k): k is SiteKit => !!k)

  it('loads every builder', () => {
    expect(kits.length).toBeGreaterThan(150)
    // One kit per builder family at least: the themes every kit builder in lib/sites/kits writes.
    expect(new Set(kits.map((k) => k.theme))).toEqual(new Set(['Midnight', 'Network', 'DAWN', 'Menswork', 'Temple', 'Designer', 'Wildheart', 'NetworkKit', 'TempleKit',
      'FreeHuman', 'NewWorld', 'CyberWitch', 'Mindless', 'Services', 'AidenTyack', 'Craftsman', 'JackUpTheVibe', 'Shear', 'Boutique', 'Travel', 'CoWork', 'Celestial', 'Alloy']))
  })

  it('cuts the function-tagged sections when the Space has none of their rows, and keeps every page', () => {
    const cutThemes = new Set<string>()
    for (const kit of kits) {
      const cut = cutKitToSpace(kit, NONE)
      expect(cut.pages.map((p) => p.slug), kit.id).toEqual(kit.pages.map((p) => p.slug))
      kit.pages.forEach((page, i) => {
        const after = cut.pages[i]!.blocks
        if (page.blocks.length) expect(after.length, `${kit.id}/${page.slug}`).toBeGreaterThan(0)
        const left = after.filter((b) => needsOf(b) !== null)
        // A needing section survives only as the hero of a page that would otherwise be empty.
        if (left.length) expect(after.map((b) => b.type), `${kit.id}/${page.slug}`).toEqual([page.blocks[0]!.type])
        // Every section tied to no function, or to one that needs nothing, stays.
        expect(after.filter((b) => needsOf(b) === null).map((b) => b.type), `${kit.id}/${page.slug}`).toEqual(page.blocks.filter((b) => needsOf(b) === null).map((b) => b.type))
        if (after.length < page.blocks.length) cutThemes.add(kit.theme)
      })
    }
    // Every builder family has at least one section the Space's features decide, except Jack Up the Vibe: one practitioner's
    // private site whose only people section is the founder card (the owner) and whose booking needs no rows.
    expect([...new Set(kits.map((k) => k.theme))].filter((t) => !cutThemes.has(t))).toEqual(['JackUpTheVibe'])
  })

  it('keeps every kit exactly as written when the Space has the rows', () => {
    for (const kit of kits) expect(cutKitToSpace(kit, ALL), kit.id).toBe(kit)
  })

  it('cuts one function at a time: no products drops only the shop sections', () => {
    for (const kit of kits) {
      const cut = cutKitToSpace(kit, { products: false })
      kit.pages.forEach((page, i) => {
        const gone = page.blocks.filter((b) => !cut.pages[i]!.blocks.some((a) => a === b || (a.type === b.type && JSON.stringify({ ...a.props, index: 0 }) === JSON.stringify({ ...b.props, index: 0 }))))
        for (const b of gone) expect(needsOf(b), `${kit.id}/${page.slug} ${b.type}`).toBe('products')
      })
    }
  })
})

describe('applyKit with the Space', () => {
  const kit: SiteKit = {
    id: 'test', version: 1, theme: 'Alloy', niche: 'general', label: 'Test', description: '',
    pages: [
      { slug: 'home', label: 'Home', seo: { title: '', description: '' }, blocks: [{ type: 'RoleHero' }, { type: 'RoleShop' }, { type: 'RoleMembership' }, { type: 'RolePeople', props: { variant: 'grid' } }, { type: 'RoleGatherings' }, { type: 'RoleFaq' }] },
      { slug: 'shop', label: 'Shop', seo: { title: '', description: '' }, blocks: [{ type: 'RoleShop' }] },
    ],
  }
  const types = (r: ReturnType<typeof applyKit>, slug: string) => (r.ok ? (r.snapshot.pages.find((p) => p.slug === slug)!.doc.content as { type: string }[]).map((b) => b.type) : r.error)

  it('leaves out shop, plans, team and events a Space does not have, keeping the hero and the questions', () => {
    const r = applyKit({ theme: 'Alloy', pages: [] }, kit, 'replace', undefined, { products: false, plans: false, team: false, events: false })
    expect(types(r, 'home')).toEqual(['RoleHero', 'RoleFaq'])
    expect(types(r, 'shop')).toEqual(['RoleShop'])
  })

  it('keeps them when the Space has the rows, and writes every section when no Space is given', () => {
    const all = ['RoleHero', 'RoleShop', 'RoleMembership', 'RolePeople', 'RoleGatherings', 'RoleFaq']
    expect(types(applyKit({ theme: 'Alloy', pages: [] }, kit, 'replace', undefined, { products: true, plans: true, team: true, events: true }), 'home')).toEqual(all)
    expect(types(applyKit({ theme: 'Alloy', pages: [] }, kit, 'replace'), 'home')).toEqual(all)
    expect(types(applyKit({ theme: 'Alloy', pages: [] }, kit, 'add', undefined, { team: false }), 'home')).toEqual(all.filter((t) => t !== 'RolePeople'))
  })
})
