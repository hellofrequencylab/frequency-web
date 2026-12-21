// THE SHEAR CHROME (the "Shear Karma" design system: assets/Logos and the NavBar / SiteFooter components). PRIVATE to the Space
// `shear-karma` like its theme.
//
//   · THE LOCKUP: the round leaf-wreath mark with SHEAR KARMA set through its middle. It is a single-ink line drawing on a transparent
//     ground, never on a card: ink on Linen, sand on Evening and on the forest footer (the skin swaps them). The name is in the mark,
//     so the text name is kept for screen readers only. A Space that uploaded a logo of its own has it in place of the mark.
//   · THE CREDIT: the quiet line, never the badge, so the forest footer keeps its calm.
//
// Every size and color is the skin's (components/sites/shear-css.ts, `.shk-*`); nothing here spells a value.

/** The design's marks (assets/Logos), served from public/: the supplied mark recoloured, nothing redrawn. */
export const SHEAR_MARK_SRC = { linen: '/sites/shear/logo/shear-karma-mark-ink.webp', evening: '/sites/shear/logo/shear-karma-mark-sand.webp' } as const

/** The design's footer words (components/SiteFooter): the credit, the trademark line under the mark, the studio's address lines,
 *  its three certifications and the three column titles. Used when the Space has not written a footer of its own. */
export const SHEAR_CHROME_COPY = {
  credit: 'Built on Frequency',
  line: 'Shear Karma… Changing lives one hair at a time.™',
  address: ['2810 Pio Pico Drive, Suite B', 'Carlsbad, CA 92008', '(760) 402-5844 · hello@shearkarma.com'],
  certifications: ['Certified California Green Business', 'Green Circle Salon', 'Kindness Certified 2026'],
  columns: { visit: 'Visit', belong: 'Belong', story: 'Story' },
} as const

interface FooterLink { label: string; href: string }

/** The Collective uses the same private skin as the original site. The short menu still carries the Collective tagline.
 *  Read the last path segment so custom labels, previews under a path and the hosted site all work. */
function collectiveKey(link: FooterLink) {
  const slug = link.href.split(/[?#]/, 1)[0]?.replace(/\/+$/, '').split('/').pop()
  return (slug || link.label.trim()).toLowerCase()
}

export function isShearCollective(spaceSlug: string | null | undefined, tagline: string | null | undefined, links: readonly FooterLink[]) {
  if (spaceSlug !== 'shearkarma') return false
  if (tagline?.trim() === 'Healing Collective · Carlsbad, California') return true
  return links.some((l) => collectiveKey(l) === 'rooms') && links.some((l) => collectiveKey(l) === 'practitioners')
}

const COLLECTIVE_DETAILS = new Map<string, string>([
  ['map', 'See the whole Collective at a glance'],
  ['collective', 'Propose a workshop or ask about joining'],
  ['practitioners', 'Meet the people behind each practice'],
  ['events', 'Circles, sound baths and group sessions'],
  ['calendar', 'Find a date that works for you'],
  ['gatherings', 'Circles, sound baths and group sessions'],
  ['workshops', 'Classes, workshops and training'],
  ['rooms', 'Compare private rooms and the main space'],
  ['membership', 'See practitioner benefits and room rates'],
  ['memberships', 'See practitioner benefits and room rates'],
  ['shop', 'Sessions and goods from the Collective'],
  ['visit', 'Find us in Carlsbad or send a message'],
  ['contact', 'Send a question to the Collective'],
])

function collectiveGroup(link: FooterLink) {
  switch (collectiveKey(link)) {
    case 'calendar':
    case 'events':
    case 'gatherings':
    case 'workshops':
      return 'Gather'
    case 'collective':
    case 'rooms':
    case 'membership':
    case 'memberships':
      return 'Host'
    default:
      return 'Explore'
  }
}

function collectiveNav(pages: readonly ShearNavLink[]): ShearNavLink[] {
  const out: ShearNavLink[] = []
  const schedule = pages.find((l) => collectiveKey(l) === 'calendar') ?? pages.find((l) => collectiveKey(l) === 'gatherings')
  const panel = (label: string, lyric: string, items: readonly ShearNavLink[], linkedLabel = false) => {
    const first = items[0]
    if (!first) return
    if (items.length === 1 && !linkedLabel) {
      out.push(first)
      return
    }
    out.push({
      label, href: first.href, current: linkedLabel ? !!first.current : items.some((l) => l.current),
      mega: {
        lyric, linkedLabel,
        links: items.map((l) => ({ label: l.label, href: l.href, desc: COLLECTIVE_DETAILS.get(collectiveKey(l)) ?? null })),
        feature: label === 'Explore' && schedule ? {
          title: schedule.label, desc: 'Find your next gathering in Carlsbad', href: schedule.href,
          img: '/sites/shear/photos/leaf-blades.webp', pos: 'center',
        } : null,
      },
    })
  }
  const map = pages.find((l) => collectiveKey(l) === 'map')
  const explore = pages.filter((l) => collectiveGroup(l) === 'Explore' && !['map', 'shop'].includes(collectiveKey(l)))
  if (map) explore.unshift({ ...map, label: 'Map' })
  panel('Explore', 'Meet the Collective.', explore, !!map)
  panel('Gather', 'Find a time to join us.', pages.filter((l) => collectiveGroup(l) === 'Gather'))
  panel('Host', 'Bring your practice to Carlsbad.', pages.filter((l) => collectiveGroup(l) === 'Host'))
  out.push(...pages.filter((l) => collectiveKey(l) === 'shop'))
  return out
}

export function ShearCollectiveFooterBrand() {
  return (
    <>
      <p className="shk-footer-line">Healing Collective</p>
      <address className="shk-footer-address">
        <span>2810 Pio Pico Drive, Suite B</span>
        <span>Carlsbad, CA 92008</span>
      </address>
    </>
  )
}

const VISIT = /salon|spa|healing|gathering|book/i
const BELONG = /member|collective|gift|rent|space/i

/** The design's footer columns from the site's own pages: Visit (the salon, spa, healing and gatherings), Belong (memberships, the
 *  Collective) and Story (everything else). A footer the Space wrote keeps its own columns. */
export function shearFooterColumns(links: readonly FooterLink[], saved: readonly { title: string; links: FooterLink[]; lines?: string[] }[] | null | undefined, collective = false) {
  if (saved?.length) return saved.map((c) => ({ title: c.title, links: c.links, lines: c.lines }))
  if (collective) {
    const pages = links.filter((l) => !/^home$/i.test(l.label))
    return ['Explore', 'Gather', 'Host']
      .map((title) => ({ title, links: pages.filter((l) => collectiveGroup(l) === title) }))
      .filter((c) => c.links.length > 0)
  }
  const visit: FooterLink[] = []
  const belong: FooterLink[] = []
  const story: FooterLink[] = []
  for (const l of links) {
    if (/^home$/i.test(l.label)) continue
    ;(VISIT.test(l.label) ? visit : BELONG.test(l.label) ? belong : story).push(l)
  }
  const C = SHEAR_CHROME_COPY.columns
  return [{ title: C.visit, links: visit }, { title: C.belong, links: belong }, { title: C.story, links: story }].filter((c) => c.links.length > 0)
}

/** Under the mark in the forest footer: the trademark line in the italic face, the address lines, then the certifications as quiet
 *  outlined chips, as the design draws them. */
export function ShearFooterBrand() {
  const C = SHEAR_CHROME_COPY
  return (
    <>
      <p className="shk-footer-line">{C.line}</p>
      <address className="shk-footer-address">{C.address.map((a) => <span key={a}>{a}</span>)}</address>
      <ul className="shk-footer-certs">{C.certifications.map((c) => <li key={c}>{c}</li>)}</ul>
    </>
  )
}

export function ShearMark({ logoUrl = null }: { logoUrl?: string | null }) {
  if (logoUrl) {
    // eslint-disable-next-line @next/next/no-img-element -- the operator's own logo on an arbitrary host
    return <img src={logoUrl} alt="" className="shk-mark" width={56} height={56} />
  }
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- the theme's own mark, a static file */}
      <img src={SHEAR_MARK_SRC.linen} alt="" className="shk-mark shk-mark--linen" width={56} height={56} />
      {/* eslint-disable-next-line @next/next/no-img-element -- the theme's own mark, a static file */}
      <img src={SHEAR_MARK_SRC.evening} alt="" className="shk-mark shk-mark--evening" width={56} height={56} />
    </>
  )
}

export function ShearLogo({ name, logoUrl = null }: { name: string; logoUrl?: string | null }) {
  return (
    <span className="shk-logo">
      <ShearMark logoUrl={logoUrl} />
      <span className="shk-logo-name">{name}</span>
    </span>
  )
}

/** THE SHEAR MEGA MENU: the studio's pages sorted into four top-level items, so the bar fits a laptop and a visitor sees the
 *  shape of the place at a glance. Services opens on the three ways in (each with its line) beside a photograph that books a
 *  visit; Gatherings and Memberships stay plain links; About opens on the story, the Collective and how to find and reach the
 *  studio. A page the sort does not know joins About, so nothing the Space adds is ever hidden. */
const SERVICES = /salon|spa|healing|body/i
const PLAIN = /gathering|member/i
const DESC: [RegExp, string][] = [
  [/salon/i, 'Non-toxic color, cuts and care'],
  [/spa|body/i, 'Intuitive massage, scalp spa and red light'],
  [/healing/i, 'Reiki, Soul Rejuvenation and one-to-one sessions'],
  [/story/i, 'Non-toxic since 2011, and why'],
  [/collective/i, 'The practitioners who share our rooms'],
  [/journal/i, 'Notes on slow beauty'],
  [/visit/i, 'Hours, parking and how to find us'],
  [/contact/i, 'Write to us, a person will answer'],
]
const descOf = (label: string) => DESC.find(([re]) => re.test(label))?.[1] ?? null

export interface ShearNavLink {
  href: string
  label: string
  current?: boolean
  mega?: { linkedLabel?: boolean; lyric: string; links: { label: string; desc: string | null; href: string }[]; feature: { title: string; desc: string; href: string; img: string; pos: string } | null } | null
}

export function shearNavLinks(links: readonly { href: string; label: string; current?: boolean }[], homeHref: string, bookHref: string | null, collective = false): ShearNavLink[] {
  const pages = links.filter((l) => l.href !== homeHref && !/^home$/i.test(l.label))
  if (collective) return collectiveNav(pages)
  const services = pages.filter((l) => SERVICES.test(l.label) && !PLAIN.test(l.label))
  const plain = pages.filter((l) => PLAIN.test(l.label))
  const about = pages.filter((l) => !services.includes(l) && !plain.includes(l))
  const door = (l: { href: string; label: string }) => ({ label: l.label, desc: descOf(l.label), href: l.href })
  const out: ShearNavLink[] = []
  if (services.length) {
    out.push({
      href: services[0]!.href,
      label: 'Services',
      current: services.some((l) => l.current),
      mega: {
        lyric: 'Three ways in, under one roof.',
        links: services.map(door),
        feature: bookHref ? { title: 'Book a visit', desc: 'Salon, spa and healing, every visit begins with a consultation.', href: bookHref, img: '/sites/shear/photos/golden-hour-profile.webp', pos: 'center 30%' } : null,
      },
    })
  }
  for (const l of plain) out.push({ href: l.href, label: l.label, current: l.current })
  if (about.length === 1) out.push({ href: about[0]!.href, label: about[0]!.label, current: about[0]!.current })
  else if (about.length) out.push({ href: about[0]!.href, label: 'About', current: about.some((l) => l.current), mega: { lyric: 'A non-toxic house in Carlsbad since 2011.', links: about.map(door), feature: null } })
  return out
}
