import type { WebsiteSnapshot } from '@/lib/sites/editor/state'
import { RESERVED_WEBSITE_SLUGS, validWebsiteSnapshot } from '@/lib/sites/editor/state'
import { cutPageToFunctions, keepsSection, SITE_FUNCTIONS, siteHasFrom, type SiteHasRows } from '@/lib/sites/site-functions'
import type { KitApplyMode, KitPage, SiteKit } from './types'

const MAX_PAGES = 30

type KitApplyResult =
  | { ok: true; snapshot: WebsiteSnapshot; added: string[]; renamed: Record<string, string> }
  | { ok: false; error: string }

/** A kit page as a website page. Every block is flagged `sample` so the editor can show what still needs the owner's words. */
type Defaults = (type: string) => Record<string, unknown> | undefined

function kitPageDoc(page: KitPage, slug: string, defaults?: Defaults): WebsiteSnapshot['pages'][number] {
  return {
    slug, label: page.label, seo: { ...page.seo }, comments: [],
    doc: { root: {}, content: page.blocks.map((b, i) => ({ type: b.type, props: { ...structuredClone(defaults?.(b.type) ?? {}), ...structuredClone(b.props ?? {}), id: `kit-${slug}-${i}`, sample: true } })) },
  }
}

function freeSlug(slug: string, taken: Set<string>): string {
  if (!taken.has(slug) && !RESERVED_WEBSITE_SLUGS.has(slug)) return slug
  for (let n = 1; n < 100; n++) {
    const next = `${slug}-kit${n > 1 ? `-${n}` : ''}`.slice(0, 64)
    if (!taken.has(next) && !RESERVED_WEBSITE_SLUGS.has(next)) return next
  }
  return `${slug.slice(0, 50)}-kit-${taken.size}`
}

/** THE SPACE'S FEATURES (LIVE-4934). A kit applied to a real Space leaves out each section whose function needs rows the
 *  Space does not have yet (a Shop with no products, Plans with no plans, a Team with no team, events with none on the
 *  calendar), through the theme-neutral map every kit reads (lib/sites/site-functions.ts). A section tied to no function
 *  stays, a page where nothing is cut is left exactly as the kit wrote it, and a page that would end up empty keeps its
 *  hero. A row kind the Space reader could not tell counts as present. PURE. */
export function cutKitToSpace(kit: SiteKit, rows: SiteHasRows): SiteKit {
  const has = siteHasFrom(rows)
  const on = new Set(SITE_FUNCTIONS.filter((f) => f.needs === null || has(f.needs)).map((f) => f.id))
  let changed = false
  const pages = kit.pages.map((p) => {
    if (p.blocks.every((b) => keepsSection(b, on))) return p
    changed = true
    return { ...p, blocks: cutPageToFunctions(p.blocks, on) }
  })
  return changed ? { ...kit, pages } : kit
}

/** `defaults` gives each block its registered default props (the editor passes the block config's), so a kit
 *  only states what differs and a block never renders with a field missing. */
/** `space` says what the Space carries (spaceSiteHas): when given, the kit's sections for features it does not use yet are
 *  left out (cutKitToSpace). Left out, every section is written, as for a preview with no Space behind it. */
/** Pure: the draft a kit would make. Nothing is saved here; the editor previews it, commits it as one
 *  undoable step, and the owner publishes when ready. Comments stay on pages the site already had. */
export function applyKit(draft: WebsiteSnapshot, whole: SiteKit, mode: KitApplyMode, defaults?: Defaults, space?: SiteHasRows): KitApplyResult {
  const kit = space ? cutKitToSpace(whole, space) : whole
  let next: WebsiteSnapshot
  const added: string[] = []
  const renamed: Record<string, string> = {}
  if (mode === 'theme') {
    next = { ...structuredClone(draft), theme: kit.theme }
  } else if (mode === 'replace') {
    const pages = kit.pages.map((p) => { added.push(p.slug); return kitPageDoc(p, p.slug, defaults) })
    const ownAccent = draft.brand?.accent != null
    next = {
      ...structuredClone(draft), theme: kit.theme, pages,
      ...(kit.chrome ? { chrome: { ...kit.chrome } } : {}),
      ...(kit.accent && !ownAccent ? { brand: { ...draft.brand, accent: kit.accent } } : {}),
    }
  } else {
    const taken = new Set(draft.pages.map((p) => p.slug))
    const pages = [...structuredClone(draft.pages)]
    for (const p of kit.pages) {
      const slug = freeSlug(p.slug, taken)
      if (slug !== p.slug) renamed[p.slug] = slug
      taken.add(slug); added.push(slug)
      pages.push(kitPageDoc(p, slug, defaults))
    }
    if (pages.length > MAX_PAGES) return { ok: false, error: `This website would have ${pages.length} pages. Remove ${pages.length - MAX_PAGES} before adding this kit.` }
    next = { ...structuredClone(draft), theme: kit.theme, pages }
  }
  if (!validWebsiteSnapshot(next)) return { ok: false, error: 'This kit could not be applied to your website. Nothing was changed.' }
  return { ok: true, snapshot: next, added, renamed }
}

export interface KitChanges {
  /** Page names the site has now. */
  now: string[]
  /** Page names after "Add its pages" and after "Replace my pages", or why that mode cannot run. */
  add: string[] | string
  replace: string[] | string
  /** The theme the kit would switch the site to (the same for all three modes). */
  theme: string
}

/** Pure: what each mode would leave the page list as, for the side-by-side beside a kit. Words stay unread. */
export function kitChanges(draft: WebsiteSnapshot, kit: SiteKit): KitChanges {
  const names = (mode: KitApplyMode) => { const r = applyKit(draft, kit, mode); return r.ok ? r.snapshot.pages.map((p) => p.label) : r.error }
  return { now: draft.pages.map((p) => p.label), add: names('add'), replace: names('replace'), theme: kit.theme }
}
