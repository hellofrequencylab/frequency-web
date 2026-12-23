import Link from 'next/link'
import { CalendarDays, LayoutTemplate, Tag } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate, AdminSection } from '@/components/templates'
import { Badge } from '@/components/ui/badge'
import { buttonClasses } from '@/components/ui/button'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { Wordmark } from '@/components/layout/wordmark'
import { NEW_WORLD_KIT_INDEX } from '@/lib/sites/kits/new-world-profile-index'
import { NEW_WORLD_DAY_CSS, NEW_WORLD_TOKENS_CSS } from '@/lib/theme/new-world'
import {
  NEW_WORLD_TEMPLATE_SURFACES,
  newWorldTemplates,
  type NewWorldTemplateRow,
  type NewWorldTemplateSection,
  type NewWorldTemplateSurface,
} from '@/lib/theme/new-world-templates'
import { NEW_WORLD_TEMPLATES_CSS, newWorldTemplatesHoverCss } from './templates-css'

export const metadata = { title: 'New World templates · Admin' }

export const dynamic = 'force-dynamic'

// NEW WORLD TEMPLATES (BLD-214F; the acceptance handoff's Templates.dc.html, screen 6 of 6). Staff only. One kit, drawn four
// times: the Spotlight, the Space page, the website Home and the email, each from the code that feeds that surface
// (lib/theme/new-world-templates.ts), so the page shows where the four agree and where they do not. The page is Frequency chrome;
// only the specimen panels wear New World's tokens (Night or Day), and nothing here reaches a Space's own site.

type Search = { kit?: string; off?: string; th?: string }

const SURFACE_LABEL: Record<NewWorldTemplateSurface, string> = { spotlight: 'Spotlight', space: 'Space page', site: 'Website home', email: 'Email' }
const ICON = { tag: Tag, calendar: CalendarDays } as const
const FnIcon = ({ name, size }: { name: string; size: number }) => {
  const I = ICON[name as keyof typeof ICON] ?? Tag
  return <I width={size} height={size} aria-hidden />
}

function href(s: Search, patch: Search): string {
  const q = new URLSearchParams()
  for (const [k, v] of Object.entries({ ...s, ...patch })) if (v && !(k === 'off' && v === 'none') && !(k === 'th' && v === 'night')) q.set(k, v)
  const qs = q.toString()
  return `/admin/appearance/templates${qs ? `?${qs}` : ''}`
}

/** One shared row. `k` ties it to the same row on the other surfaces for the hover aid. */
function Row({ r, k }: { r: NewWorldTemplateRow; k: string }) {
  return (
    <div className="nwt-row" data-k={k}>
      <span>{r.t}</span>
      <span>{r.pm || ' '}</span>
    </div>
  )
}

function Rows({ rows, keyOf, empty }: { rows: NewWorldTemplateRow[]; keyOf: (t: string) => string; empty: string }) {
  if (!rows.length) return <p className="nwt-empty">{empty}</p>
  return (
    <>
      {rows.map((r, i) => (
        <Row key={`${r.t}-${i}`} r={r} k={keyOf(r.t)} />
      ))}
    </>
  )
}

const caption = 'nwt-cap text-meta font-semibold uppercase text-muted'

export default async function NewWorldTemplatesPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin('janitor')
  const search = await searchParams
  const th: 'night' | 'day' = search.th === 'day' ? 'day' : 'night'
  const t = newWorldTemplates(search.kit, search.off)
  const s: Search = { kit: t.kit, off: t.off ?? undefined, th }

  // One key per function and title, so the same row lights on every surface that carries it.
  const keys = new Map<string, string>()
  const keyFor = (sec: NewWorldTemplateSection) => (title: string) => {
    const id = `${sec.id}:${title}`
    if (!keys.has(id)) keys.set(id, `${sec.id}${keys.size}`)
    return keys.get(id)!
  }
  const on = (sec: NewWorldTemplateSection, surface: NewWorldTemplateSurface) => sec.rows[surface] !== null
  const offChoices = [...t.sections.map((x) => x.id), ...(t.off ? [t.off] : [])]
  const offLabel = (id: string) => ({ services: 'Services off', events: "What's Happening off", shop: 'Shop off' })[id] ?? id
  const sectionsOn = (surface: NewWorldTemplateSurface) => t.sections.filter((x) => on(x, surface))
  const offNote = t.off
    ? `${{ services: 'Services', events: "What's Happening", shop: 'Shop' }[t.off]} is off: it is gone from all four, with no gap where it was.`
    : t.kitOff.length
      ? `The ${t.kitLabel} kit has no ${t.kitOff.map((x) => ({ services: 'Services', events: "What's Happening", shop: 'Shop' })[x]).join(' or ')} section on its website.`
      : 'All three functions shown here are on for this kit.'

  const surfaces = (
    <>
      <figure data-screen-label="Spotlight">
        <figcaption className={caption}>Spotlight</figcaption>
        <div data-house-theme="new-world" data-th={th} className="nwt-th nwt-frame nwt-spot">
          <span className="nwt-avatar" aria-hidden />
          <div className="nwt-name">{t.name}</div>
          {sectionsOn('spotlight').map((sec) => (
            <div key={sec.id} className="nwt-card">
              <div className="nwt-door">
                <FnIcon name={sec.icon} size={17} />
                {sec.door}
              </div>
              <Rows rows={sec.rows.spotlight!} keyOf={keyFor(sec)} empty="A door only: the Spotlight record lists no rows here." />
            </div>
          ))}
          <span className="nwt-btn">{t.cta}</span>
        </div>
      </figure>

      <figure data-screen-label="Space page">
        <figcaption className={caption}>Space page · Frequency frame</figcaption>
        <div className="rounded-card bg-surface p-4 lift-1">
          <Wordmark className="h-4 w-auto" />
          <div data-house-theme="new-world" data-th="day" className="nwt-space mt-3 rounded-card border border-border bg-surface p-4 text-text lift-1">
            <div className="flex items-center gap-2.5">
              <span className="nwt-accent block h-9 w-9 shrink-0 rounded-pill" aria-hidden />
              <div className="min-w-0">
                <div className="nwt-disp text-body text-text">{t.name}</div>
                <div className="text-body-sm text-muted">Space · {t.kitLabel} kit</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-3.5 border-b border-border text-meta font-semibold text-muted">
              <span className="nwt-tab-on py-2 text-text">Home</span>
              {sectionsOn('space').map((sec) => (
                <span key={sec.id} className="py-2">
                  {sec.tab}
                </span>
              ))}
              <span className="py-2">About</span>
            </div>
            {sectionsOn('space').map((sec) => (
              <div key={sec.id} className="mt-4">
                <div className="pb-2 text-body-sm font-semibold text-text">{sec.label}</div>
                <p className="border-t border-dashed border-border py-2 text-body-sm text-muted">Lists the Space&apos;s own {sec.tab} records. A kit adds no rows here.</p>
              </div>
            ))}
            <span className="nwt-accent mt-3.5 block truncate rounded-pill px-4 py-2.5 text-center text-body-sm font-semibold">{t.cta}</span>
          </div>
        </div>
      </figure>

      <figure data-screen-label="Website home">
        <figcaption className={caption}>Website home</figcaption>
        <div data-house-theme="new-world" data-th={th} className="nwt-th nwt-frame nwt-site">
          <div className="nwt-bar">
            <span className="nwt-logo">
              <span className="nwt-dot" aria-hidden />
              <span className="truncate">{t.name}</span>
            </span>
            <span>Ways in</span>
            <span>Our story</span>
            <span className="nwt-btn nwt-btn--sm">{t.cta}</span>
          </div>
          <div className="nwt-hero">
            <div className="nwt-h">
              {t.hero.title} <em>{t.hero.em}</em>
            </div>
          </div>
          {sectionsOn('site').map((sec) => (
            <div key={sec.id} className="nwt-sec">
              <div className="nwt-eyebrow">
                <FnIcon name={sec.icon} size={15} />
                {sec.label}
              </div>
              <Rows rows={sec.rows.site!} keyOf={keyFor(sec)} empty="This section lists no rows yet." />
            </div>
          ))}
          <div className="nwt-foot">{t.name}, a {t.kitLabel} kit sample</div>
        </div>
      </figure>

      <figure data-screen-label="Email">
        <figcaption className={caption}>Email</figcaption>
        <div data-house-theme="new-world" data-th={th} className="nwt-th nwt-frame nwt-mail">
          <table role="presentation">
            <tbody>
              <tr>
                <td className="nwt-kick">{t.name}</td>
              </tr>
              <tr>
                <td className="nwt-subj">What this kit sends</td>
              </tr>
              {sectionsOn('email').map((sec) => (
                <tr key={sec.id}>
                  <td className="nwt-mail-sec">
                    <div className="nwt-label">
                      {sec.label}
                      <small>{sec.email ? `The ${sec.email.type} email · ${sec.email.subject}` : 'Sends no email'}</small>
                    </div>
                    <Rows rows={sec.rows.email!} keyOf={keyFor(sec)} empty="The kit hands this email no rows." />
                  </td>
                </tr>
              ))}
              <tr>
                <td className="nwt-mail-cta">
                  <span className="nwt-btn nwt-btn--md">{t.cta}</span>
                </td>
              </tr>
            </tbody>
          </table>
          <p className="nwt-note">Sample email words from the kit. Sent with Frequency.</p>
        </div>
      </figure>
    </>
  )
  // The keys exist once the surfaces are built above, so the hover rules are written after.
  const hover = newWorldTemplatesHoverCss([...keys.values()])

  return (
    <AdminTemplate
      icon={LayoutTemplate}
      eyebrow="Theme Studio"
      title="New World templates"
      description="One kit drawn on all four surfaces, each read from the code that feeds that surface, so you can see which rows read the same everywhere."
      actions={
        <Link href="/admin/appearance/conformance" className={buttonClasses('secondary', 'md')}>
          New World checks
        </Link>
      }
    >
      <style dangerouslySetInnerHTML={{ __html: NEW_WORLD_TOKENS_CSS + NEW_WORLD_DAY_CSS + NEW_WORLD_TEMPLATES_CSS + hover }} />
      <AdminSection>
        <div className="flex flex-col gap-3">
          <SegmentedLinks label="Kit" scroll={false} activeHref={href(s, {})} links={NEW_WORLD_KIT_INDEX.map((k) => ({ href: href(s, { kit: k.niche, off: undefined }), label: k.label }))} />
          <div className="flex flex-wrap gap-3">
            <SegmentedLinks
              label="Function off"
              scroll={false}
              activeHref={href(s, {})}
              links={[{ href: href(s, { off: undefined }), label: 'All on' }, ...offChoices.map((id) => ({ href: href(s, { off: id }), label: offLabel(id) }))]}
            />
            <SegmentedLinks
              label="Register"
              scroll={false}
              activeHref={href(s, {})}
              links={[
                { href: href(s, { th: 'night' }), label: 'Night' },
                { href: href(s, { th: 'day' }), label: 'Day' },
              ]}
            />
          </div>
        </div>
      </AdminSection>

      <AdminSection
        title="One record, four surfaces"
        description={`${t.name}, the ${t.kitLabel} kit's sample Space, drawn four times. A row whose title reads the same on every surface that lists it lights up on all of them when you hover it. ${offNote}`}
      >
        <div className="nwt nwt-grid">
          <div className="nwt-cols">{surfaces}</div>
        </div>
      </AdminSection>

      <AdminSection title="Where the four agree" description="Rows match by title, the same rule as the surface parity check. A price the website leaves for the owner to set does not count as a difference.">
        <ul className="divide-y divide-border">
          {t.sections.map((sec) => {
            const listing = NEW_WORLD_TEMPLATE_SURFACES.filter((x) => sec.rows[x]?.length)
            const missing = NEW_WORLD_TEMPLATE_SURFACES.filter((x) => sec.rows[x] === null)
            const same = listing.length > 1 && listing.every((x) => sec.rows[x]!.every((r) => r.shared))
            return (
              <li key={sec.id} className="flex flex-col gap-1.5 py-3 sm:flex-row sm:items-start sm:gap-4">
                <span className="sm:w-28 sm:shrink-0">
                  <Badge tone={same ? 'success' : 'warning'}>{same ? 'Same rows' : 'Differs'}</Badge>
                </span>
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-text">{sec.label}</span>
                  <span className="block text-body-sm text-muted">
                    {listing.length
                      ? listing.map((x) => `${SURFACE_LABEL[x]}: ${sec.rows[x]!.filter((r) => r.shared).length} of ${sec.rows[x]!.length} rows shared`).join(' · ')
                      : 'No surface lists rows for this function.'}
                    {missing.length ? `. No section on ${missing.map((x) => SURFACE_LABEL[x]).join(', ')}.` : '.'}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      </AdminSection>
    </AdminTemplate>
  )
}
