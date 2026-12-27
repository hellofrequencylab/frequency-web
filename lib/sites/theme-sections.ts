// Kit sections (LIVE-4638). The private theme sites (Daniel Tyack, Conscious Copper Armory, Alloy) draw their pages from their
// own design kit instead of the block document, so the website editor had nothing to pick or move on them. Each kit section
// now carries a stable key (`data-theme-section="kit-<page>-<part>"`), its layout root carries `data-el-root` and the parts an
// author may place carry `data-el` names, exactly as registry blocks do (lib/sites/element-layout.ts). Their placements live in
// the HOME page's `websiteLayout`, keyed by the kit section key, because the kit's pages are not the editor's pages: one place to
// write, one place for the public site to read. Like element-layout.ts this module is on the public render path: tiny and pure.

import { sectionNamedPlacementCss, isElementName } from './element-layout'
import { sectionPinCss } from './element-pins'

const KIT_KEY = /^kit-[a-z0-9]+(?:-[a-z0-9]+){0,8}$/

/** The key a kit section is stored under: `kit-home-hero`. Parts are lower-cased and slugged; null when nothing usable is left. */
export function kitSectionKey(page: string, part: string): string | null {
  const slug = (value: string) => value.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').split('-').slice(0, 4).join('-')
  const key = `kit-${slug(page)}-${slug(part)}`
  return KIT_KEY.test(key) ? key : null
}

export const isKitSectionKey = (key: unknown): key is string => typeof key === 'string' && KIT_KEY.test(key)

/** A readable name for a kit section in the editor: `kit-home-hero` reads "Home: hero". */
export function kitSectionLabel(key: string): string {
  const [page = '', ...rest] = key.replace(/^kit-/, '').split('-')
  const words = rest.join(' ')
  const cap = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)
  return words ? `${cap(page)}: ${words}` : cap(page)
}

type DeviceEntry = { placements?: Record<string, unknown>; pins?: Record<string, unknown>; elementAlign?: unknown }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const MEDIA = { desktop: '@media(min-width:601px)', tablet: '@media(min-width:601px) and (max-width:1024px)', phone: '@media(max-width:600px)' } as const

/**
 * The sheet for every kit section that has a placement or a pin. The kit section's own element may be its layout root (most of
 * the Daniel Tyack sections), so the root selector matches the element itself as well as a descendant. The kits draw with inline
 * styles, so a placed section's root and open groups win with !important; a section with no placement gains nothing.
 */
export function kitPlacementCss(layout: unknown): string {
  if (!record(layout)) return ''
  let css = ''
  for (const [key, raw] of Object.entries(layout)) {
    if (!isKitSectionKey(key) || !record(raw)) continue
    const entry = raw as { desktop?: DeviceEntry; tablet?: DeviceEntry; phone?: DeviceEntry }
    const scope = `[data-theme-section="${key}"][data-theme-section="${key}"]`
    const root = `:is(${scope}[data-el-root],${scope} [data-el-root])`
    const placed = sectionNamedPlacementCss(scope, entry).split(`${scope} [data-el-root]`).join(root)
    let force = ''
    for (const device of ['desktop', 'tablet', 'phone'] as const) {
      const placements = entry[device]?.placements
      if (record(placements) && Object.keys(placements).some(isElementName)) force += `${MEDIA[device]}{${root}{display:grid!important}${root} [data-el-group]:not([data-el] [data-el-group]){display:contents!important}}`
    }
    css += placed + force + sectionPinCss(scope, entry)
  }
  return css
}

/** The kit placements a site's published (or draft) snapshot holds: its home page's layout, kit keys only. */
export function kitLayoutOf(snapshot: unknown): Record<string, unknown> | undefined {
  if (!record(snapshot) || !Array.isArray(snapshot.pages)) return undefined
  const home = snapshot.pages.find((page) => record(page) && page.slug === 'home') as { doc?: { root?: { props?: { websiteLayout?: unknown } } } } | undefined
  const layout = home?.doc?.root?.props?.websiteLayout
  if (!record(layout)) return undefined
  const kit = Object.fromEntries(Object.entries(layout).filter(([key]) => isKitSectionKey(key)))
  return Object.keys(kit).length ? kit : undefined
}

/** The kit placements a Space has published. Read straight from the published snapshot, whichever theme it was saved under: the
 *  kit pages draw themselves whether or not the block theme is live (theme gating in publishedWebsiteSnapshot is for blocks). */
export function publishedKitLayout(preferences: unknown): Record<string, unknown> | undefined {
  const editor = record(preferences) ? preferences.websiteEditor : null
  return kitLayoutOf(record(editor) ? editor.published : null)
}
