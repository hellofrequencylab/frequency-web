// THE WEBSITE'S ADMIN LINKS (owner ask 2026-10-08: blue admin links at the end of the menu and in a blue
// footer section). A Menswork website ends its one menu with these, in the theme's blue, and repeats them in a blue footer section. They
// show only to the Space's admins (SCAN-970): the cached page asks `check` after it loads
// (site-admin-gate.tsx), and the admin pages themselves stay gated (lib/sites/site-admin.ts).
import { SiteAdminOnly } from './site-admin-gate'

export interface SiteAdminNavLink {
  href: string
  label: string
  current?: boolean
  /** Listed in the footer's admin section only, not the header. */
  footerOnly?: boolean
}

/** The admin links: the Website builder, on the site's own host or through the console's handoff, and the
 *  Space console as the labelled Frequency link. The Executive Overview and Yearly Calendar pages were retired
 *  (owner 2026-12-15, LIVE-3874: "remove executive overview and yearly cal ... from the site as well"). The
 *  Wildheart theme keeps the builder in the footer section only. The Network theme draws it as its own admin
 *  chip, apart from the site's menu (components/sites/network-css.ts). */
export function siteAdminNavLinks(
  hrefs: { editor?: string; console: string; check?: string },
  current: 'editor' | null = null,
  theme?: 'wildheart' | 'network',
): { menu: SiteAdminNavLink[]; console: string; check?: string } {
  const check = hrefs.check ? { check: hrefs.check } : {}
  if (theme === 'network') return { menu: hrefs.editor ? [{ href: hrefs.editor, label: 'Website builder', current: current === 'editor' }] : [], console: hrefs.console, ...check }
  return {
    ...check,
    menu: hrefs.editor ? [{ href: hrefs.editor, label: 'Website builder', current: current === 'editor', footerOnly: theme === 'wildheart' }] : [],
    console: hrefs.console,
  }
}

/** The blue admin section above the footer line, drawn only for a reader `check` confirms as an admin. */
export function SiteFooterAdmin({ links, console, check }: { links: SiteAdminNavLink[]; console: string; check?: string | null }) {
  return (
    <SiteAdminOnly check={check}>
    <div className="hs-admin">
      <div className="hs-admin-in">
        <span className="hs-admin-tag">Admin</span>
        <nav aria-label="Admin" className="hs-admin-nav">
          {links.map((l) => (
            <a key={l.href} href={l.href} aria-current={l.current ? 'page' : undefined}>
              {l.label}
            </a>
          ))}
          <a href={console}>Manage on Frequency</a>
        </nav>
      </div>
    </div>
    </SiteAdminOnly>
  )
}
