import Link from 'next/link'
import { redirect } from 'next/navigation'
import { emailAppTakesOver } from '@/lib/spaces/email-app'
import { ArrowUpRight, Send } from 'lucide-react'
import { PageHeading } from '@/components/templates'
import { SITE_DESIGN } from '@/lib/theme/design'
import { AdminPageFrame } from '@/components/frequency/admin/admin-page-frame'
import { SectionHeader } from '@/components/ui/section-header'
import { spaceModuleById } from '@/lib/admin/modules/space-modules'
import { panelHrefForModule } from '@/lib/spaces/surface-hrefs'
import type { Space } from '@/lib/spaces/types'
import { EmailBody } from '@/app/(main)/spaces/[slug]/settings/email/email-body'

// THE SPACE MARKETING TAB. Email is the Email app (/spaces/<slug>/email): with the app open to this viewer the tab
// opens it (EMAIL-199). Otherwise (a plan-locked Space) the tab reads the Email lock, the one thing the old Email
// body still draws, with the other marketing tools as link-box CARDS below it (EMAIL-211: the old marketing
// dashboard and its composer popup are gone). Header grammar as before: eyebrow "People & Messages" + the
// Send-iconed "Marketing" H1. No pill sub-nav.
//
// This is a Server Component. Voice canon: no em dashes.

const TOOL_LABEL: Record<string, string> = {
  'space.marketing': 'Email design',
  'space.emailstyle': 'Email style',
  'space.reach': 'QR codes and insights',
  // Your reach (the ranking receipt) files here beside Reach (ADR-1746, amending ADR-1313).
  'space.reachreceipt': 'Your reach',
  'space.automation': 'Automation',
}

/** One marketing tool as a tappable link-box CARD into its surface: a small icon tile + the label + a
 *  one-line description + a quiet open affordance. Mirrors the console's feature-card visual (icon tile,
 *  DAWN tokens), with the ArrowUpRight that signals a jump to another surface. */
function MarketingToolCard({ id, href }: { id: string; href: string }) {
  const mod = spaceModuleById(id)
  if (!mod) return null
  const Icon = mod.Icon
  const label = TOOL_LABEL[id] ?? mod.label
  return (
    <li>
      <Link
        href={href}
        className="group flex h-full items-start gap-3 rounded-control border border-border bg-surface p-3.5 lift-1 outline-none transition-colors hover:border-border-strong hover:bg-surface-elevated focus-visible:ring-2 focus-visible:ring-primary/50 focus-visible:ring-offset-2 focus-visible:ring-offset-canvas motion-reduce:transition-none"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-control bg-primary-bg text-primary-strong">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-body-sm font-semibold text-text">{label}</span>
          <span className="mt-0.5 block text-meta text-muted">{mod.desc}</span>
        </span>
        <ArrowUpRight
          className="h-4 w-4 shrink-0 text-subtle transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary-strong motion-reduce:transition-none"
          aria-hidden
        />
      </Link>
    </li>
  )
}

export async function SpaceMarketing({
  space,
  marketingModuleIds,
}: {
  space: Space
  /** The gated marketing module ids, in catalog order (from the console's resolved manifest). */
  marketingModuleIds: string[]
  /** A staff janitor preview (kept for callers; the Email app and the lock decide what a preview sees). */
  staffViewing?: boolean
}) {
  const slug = space.slug
  // EMAIL-199: with the Email app on, the Marketing tab is the app (one home for email, no old dashboard).
  if (await emailAppTakesOver(slug)) redirect(`/spaces/${slug}/email`)

  // The other marketing tools become link-box cards below the Email lock, in catalog order, minus Email itself
  // (space.comms, that IS the body). Drop any id with no resolvable surface href (defensive).
  const tools = marketingModuleIds
    .filter((id) => id !== 'space.comms' && id in TOOL_LABEL)
    .map((id) => {
      const mod = spaceModuleById(id)
      const href = mod ? panelHrefForModule(mod, slug) : null
      return href ? { id, href } : null
    })
    .filter((t): t is { id: string; href: string } => t !== null)

  const description = 'Email for your own contacts lives in Email. Your other marketing tools are below.'
  // Under the Frequency design (SITE_DESIGN, build-time) the tab wears the admin shell's page frame: the
  // same eyebrow, title and description as the design's head, around the same body.
  const frame = (body: React.ReactNode) =>
    SITE_DESIGN === 'frequency' ? (
      <AdminPageFrame kicker="People & Messages" title="Marketing" meta={description}>
        {body}
      </AdminPageFrame>
    ) : (
      <div>
        {header}
        {body}
      </div>
    )
  const header = (
    <PageHeading
      eyebrow="People & Messages"
      title={
        <span className="inline-flex items-center gap-2">
          <Send className="h-5 w-5 shrink-0 text-primary-strong" aria-hidden />
          Marketing
        </span>
      }
      description={description}
      adminBar={false}
    />
  )

  return frame(
      <div className="space-y-8">
        {marketingModuleIds.includes('space.comms') && <EmailBody slug={slug} />}
        {tools.length > 0 && (
          <div>
            <SectionHeader title="Marketing tools" />
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {tools.map((t) => (
                <MarketingToolCard key={t.id} id={t.id} href={t.href} />
              ))}
            </ul>
          </div>
        )}
      </div>,
  )
}
