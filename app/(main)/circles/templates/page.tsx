import Link from 'next/link'
import { redirect } from 'next/navigation'
import { PenLine } from 'lucide-react'
import { IndexTemplate } from '@/components/templates'
import { resolveIndexHero } from '@/lib/layout/index-hero'
import { SectionHeader } from '@/components/ui/section-header'
import { EntityCard } from '@/components/cards/entity-card'
import { EmptyState } from '@/components/ui/empty-state'
import { TemplateCover } from '@/components/circles/template-art'
import { getCallerProfile } from '@/lib/auth'
import { canCreate } from '@/lib/core/load-capabilities'
import { PILLAR_SLUGS, type PillarSlug } from '@/lib/pillars'
import { getActiveTemplates, templatesEnabled } from '@/lib/circles/templates-data'
import { RemixButton } from '@/components/circles/builder/remix-button'
import { houseProgramByStarter } from '@/lib/programs/house-programs'

export const metadata = { title: 'Starter Circles' }

// The Starter Circles gallery (Stage 4, decision #8). Any signed-in member browses
// the staff-authored blueprints, grouped by primary Pillar; each card shows the
// name, the Card (the hook), and the Pillar, with a "Remix" button that creates a
// private draft and opens the builder. A global flag gates the whole surface; when
// it is off, a calm EmptyState stands in. "Start from scratch" links to /circles/new.
export const dynamic = 'force-dynamic'

const PILLAR_LABELS: Record<PillarSlug, string> = {
  mind: 'Mind',
  body: 'Body',
  spirit: 'Spirit',
  expression: 'Expression',
}

export default async function StarterCirclesPage() {
  const caller = await getCallerProfile()
  if (!caller) redirect('/circles')

  // ONE resolve for both branches below: enabled or not, this is the same route.
  const hero = await resolveIndexHero('/circles/templates')

  const enabled = await templatesEnabled()
  if (!enabled) {
    return (
      <IndexTemplate
        {...hero}
        eyebrow="Circles"
        title="Starter Circles"
        description="Ready-made plans for a Circle. Pick one and make it yours."
        adminBar={false}
      >
        <EmptyState
          variant="first-use"
          title="Starter Circles are not open yet"
          description="We are putting the finishing touches on these. Check back soon, or start a Circle from scratch."
          action={
            <Link
              href="/circles/new"
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2 text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated"
            >
              <PenLine className="h-4 w-4" aria-hidden /> Start from scratch
            </Link>
          }
        />
      </IndexTemplate>
    )
  }

  const templates = await getActiveTemplates()
  // A Remix mints a Circle the caller hosts, so the card buttons carry the same
  // ADR-414 gate the builder route enforces; the action re-checks it (ADR-891).
  const canRemix = await canCreate('circle.create')
  // House Program Starters lead the page in their own group (lib/programs/house-programs.ts); the rest
  // stay grouped by Pillar.
  const programStarters = templates.filter((t) => houseProgramByStarter(t.slug))
  const ideas = templates.filter((t) => !houseProgramByStarter(t.slug))

  return (
    <IndexTemplate
      {...hero}
      eyebrow="Circles"
      title="Starter Circles"
      description="Ready-made plans. Each one comes with a first meetup, a short list of what you need and an invite to send. Pick one and make it yours."
      action={
        <Link
          href="/circles/new"
          className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2 text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated"
        >
          <PenLine className="h-4 w-4" aria-hidden /> Start from scratch
        </Link>
      }
      adminBar={false}
    >
      {templates.length === 0 ? (
        <EmptyState
          variant="first-use"
          title="No Starter Circles yet"
          description="Nothing ready-made here just now. You can still start a Circle from scratch."
          action={
            <Link
              href="/circles/new"
              className="inline-flex items-center gap-1.5 rounded-control border border-border bg-surface px-3 py-2 text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated"
            >
              <PenLine className="h-4 w-4" aria-hidden /> Start from scratch
            </Link>
          }
        />
      ) : (
        <div className="space-y-8">
          {programStarters.length > 0 && (
            <section>
              <SectionHeader title="Frequency Programs" count={programStarters.length} />
              <p className="mb-3 text-body-sm leading-relaxed text-muted">
                Start your own Circle of one of Frequency&apos;s Programs. You lead it where you live; the Program&apos;s home
                Circle is where Frequency teaches it.
              </p>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {programStarters.map((t) => (
                  <EntityCard
                    key={t.id}
                    href={`/circles/starter/${t.slug}`}
                    cover={<TemplateCover imageUrl={t.imageUrl} name={t.name} slug={t.slug} primaryPillar={t.primaryPillar} />}
                    title={t.name}
                    context="Frequency Program"
                    description={t.card || t.oneLiner}
                    footer={<RemixButton templateId={t.id} canCreate={canRemix} />}
                  />
                ))}
              </div>
            </section>
          )}
          {PILLAR_SLUGS.map((pillar) => {
            const inPillar = ideas.filter((t) => t.primaryPillar === pillar)
            if (inPillar.length === 0) return null
            return (
              <section key={pillar}>
                <SectionHeader title={PILLAR_LABELS[pillar]} count={inPillar.length} />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {inPillar.map((t) => (
                    <EntityCard
                      key={t.id}
                      href={`/circles/starter/${t.slug}`}
                      cover={
                        <TemplateCover
                          imageUrl={t.imageUrl}
                          name={t.name}
                          slug={t.slug}
                          primaryPillar={t.primaryPillar}
                        />
                      }
                      title={t.name}
                      context={PILLAR_LABELS[t.primaryPillar]}
                      description={t.card || t.oneLiner}
                      footer={<RemixButton templateId={t.id} canCreate={canRemix} />}
                    />
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      )}
    </IndexTemplate>
  )
}
