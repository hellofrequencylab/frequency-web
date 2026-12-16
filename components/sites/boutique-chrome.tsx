// THE BOUTIQUE CHROME: Shear's NavBar and SiteFooter (components/sites/shear-chrome.tsx), made public and neutral for any salon, spa
// or wellness boutique (owner 2026-12-16: "duplicate themes with the full kit, available in the theme store").
//
//   · THE LOCKUP: the Space's own name, set as a wide light wordmark in the display face (Playfair wide, the theme's voice). A Space
//     that uploaded a logo has it in place of the wordmark, the name kept for screen readers. No studio's mark ships with the theme.
//   · THE CREDIT: the quiet line, never the badge, so the forest footer keeps its calm.
//
// Every size and color is the skin's (components/sites/boutique-css.ts, `.btq-*`); nothing here spells a value.

/** The theme's footer words: the credit and the three column titles. The rest of the footer is the Space's own. */
export const BOUTIQUE_CHROME_COPY = {
  credit: 'Built on Frequency',
  columns: { visit: 'Visit', belong: 'Belong', story: 'Story' },
} as const

interface FooterLink { label: string; href: string }
const VISIT = /salon|spa|service|treatment|wellness|healing|event|gathering|book|class/i
const BELONG = /member|gift|shop|package|team|collective|rent|space/i

/** The footer columns from the site's own pages: Visit (the services and events), Belong (memberships, gifts, the team) and Story
 *  (everything else). A footer the Space wrote keeps its own columns. */
export function boutiqueFooterColumns(links: readonly FooterLink[], saved: readonly { title: string; links: FooterLink[]; lines?: string[] }[] | null | undefined) {
  if (saved?.length) return saved.map((c) => ({ title: c.title, links: c.links, lines: c.lines }))
  const visit: FooterLink[] = []
  const belong: FooterLink[] = []
  const story: FooterLink[] = []
  for (const l of links) {
    if (/^home$/i.test(l.label)) continue
    ;(VISIT.test(l.label) ? visit : BELONG.test(l.label) ? belong : story).push(l)
  }
  const C = BOUTIQUE_CHROME_COPY.columns
  return [{ title: C.visit, links: visit }, { title: C.belong, links: belong }, { title: C.story, links: story }].filter((c) => c.links.length > 0)
}

/** Under the wordmark in the forest footer: the Space's own line (its footer blurb or tagline) in the italic face. */
export function BoutiqueFooterBrand({ blurb }: { blurb: string | null }) {
  return blurb ? <p className="btq-footer-line">{blurb}</p> : null
}

export function BoutiqueLogo({ name, logoUrl = null }: { name: string; logoUrl?: string | null }) {
  if (logoUrl) {
    return (
      <span className="btq-logo">
        {/* eslint-disable-next-line @next/next/no-img-element -- the operator's own logo on an arbitrary host */}
        <img src={logoUrl} alt="" className="btq-mark" width={56} height={56} />
        <span className="btq-logo-name">{name}</span>
      </span>
    )
  }
  return (
    <span className="btq-logo">
      <span className="btq-wordmark">{name}</span>
    </span>
  )
}

/** THE BOUTIQUE MEGA MENU: the studio's pages sorted into a few top-level items, so the bar fits a laptop and a visitor sees the shape
 *  of the place at a glance. Services opens on the ways in (each with its line) beside a photograph that books a visit; Events and
 *  Memberships stay plain links; About opens on the story, the team and how to find and reach the studio. A page the sort does not
 *  know joins About, so nothing the Space adds is ever hidden. */
const SERVICES = /salon|spa|body|wellness|healing|treatment|service/i
const PLAIN = /event|gathering|member/i
const DESC: [RegExp, string][] = [
  [/salon/i, 'Cuts, color and care'],
  [/spa|body/i, 'Massage, facials and rest'],
  [/wellness|healing/i, 'Breathwork, Reiki and one-to-one sessions'],
  [/story/i, 'Who we are, and why'],
  [/team|collective/i, 'The people who will care for you'],
  [/journal/i, 'Notes from the studio'],
  [/visit/i, 'Hours, parking and how to find us'],
  [/contact/i, 'Write to us, a person will answer'],
]
const descOf = (label: string) => DESC.find(([re]) => re.test(label))?.[1] ?? null

export interface BoutiqueNavLink {
  href: string
  label: string
  current?: boolean
  mega?: { lyric: string; links: { label: string; desc: string | null; href: string }[]; feature: { title: string; desc: string; href: string; img: string; pos: string } | null } | null
}

export function boutiqueNavLinks(links: readonly { href: string; label: string; current?: boolean }[], homeHref: string, bookHref: string | null): BoutiqueNavLink[] {
  const pages = links.filter((l) => l.href !== homeHref && !/^home$/i.test(l.label))
  const services = pages.filter((l) => SERVICES.test(l.label) && !PLAIN.test(l.label))
  const plain = pages.filter((l) => PLAIN.test(l.label))
  const about = pages.filter((l) => !services.includes(l) && !plain.includes(l))
  const door = (l: { href: string; label: string }) => ({ label: l.label, desc: descOf(l.label), href: l.href })
  const out: BoutiqueNavLink[] = []
  if (services.length) {
    out.push({
      href: services[0]!.href,
      label: 'Services',
      current: services.some((l) => l.current),
      mega: {
        lyric: 'Every way in, under one roof.',
        links: services.map(door),
        feature: bookHref ? { title: 'Book a visit', desc: 'Every first visit begins with a conversation.', href: bookHref, img: '/sites/boutique/photos/golden-hour-profile.webp', pos: 'center 30%' } : null,
      },
    })
  }
  for (const l of plain) out.push({ href: l.href, label: l.label, current: l.current })
  if (about.length === 1) out.push({ href: about[0]!.href, label: about[0]!.label, current: about[0]!.current })
  else if (about.length) out.push({ href: about[0]!.href, label: 'About', current: about.some((l) => l.current), mega: { lyric: 'Who we are and where to find us.', links: about.map(door), feature: null } })
  return out
}
