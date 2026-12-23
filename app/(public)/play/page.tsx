import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Map } from 'lucide-react'
import { EntityCard } from '@/components/cards/entity-card'
import { IndexTemplate } from '@/components/templates'
import { EmptyState } from '@/components/ui/empty-state'
import { getMyProfileId } from '@/lib/auth'
import { huntSwitchOn } from '@/lib/hunts/flags'
import { listPublicTrails, listStartedTrails } from '@/lib/hunts/run-store'
import { resolveIndexHero } from '@/lib/layout/index-hero'

// FIND A TRAIL (LIVE-4806, docs/hunts/DECISIONS-D1.md: `/play` is the browse page). The public Trails a
// person at Frequency has looked at, and above them the ones this member has started. Dark until
// HUNTS_ENABLED is on: it 404s like a page that does not exist. An unlisted Trail is never named here
// except to a member who already started it. No stop, place or clue is read.
export const metadata: Metadata = { title: 'Find a trail', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function FindTrailPage() {
  if (!huntSwitchOn('enabled')) notFound()
  const profileId = await getMyProfileId()
  const [trails, started, hero] = await Promise.all([listPublicTrails(), profileId ? listStartedTrails(profileId) : [], resolveIndexHero('/play')])
  const authoring = huntSwitchOn('authoring')

  return (
    <div className="wrap">
      <div className="py-8 sm:py-12">
        <IndexTemplate
          {...hero}
          title="Find a trail"
          description="Follow the clues from stop to stop. Your progress is saved, so you can leave and come back."
          action={authoring ? <Link href="/hunts/new" prefetch={false} className="btn pa">Make a trail</Link> : undefined}
          adminBar={false}
        >
          <div className="space-y-10">
            {started === null ? (
              <p role="status" className="text-body-sm text-muted">We could not load the trails you started. Try again in a moment.</p>
            ) : started.length > 0 && (
              <section aria-labelledby="carry-on-heading" className="space-y-3">
                <h2 id="carry-on-heading" className="text-body font-semibold">Carry on</h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {started.map((t) => (
                    <li key={t.slug}>
                      <EntityCard href={`/hunts/${encodeURIComponent(t.slug)}/play`} title={t.title} description={t.description ?? undefined} meta={t.finished ? 'Finished' : t.paused ? 'Paused, your progress is safe' : 'Started'} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section aria-labelledby="public-trails-heading" className="space-y-3">
              <h2 id="public-trails-heading" className="text-body font-semibold">Public trails</h2>
              {trails === null ? (
                <EmptyState variant="error" title="Trails are unavailable" description="Try again in a moment." />
              ) : trails.length === 0 ? (
                <EmptyState icon={Map} title="No public trails yet" description={authoring ? 'Make the first one with three stops.' : 'If someone sent you a link to a trail, it still works.'} />
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {trails.map((t) => (
                    <li key={t.slug}>
                      <EntityCard href={`/play/${encodeURIComponent(t.slug)}`} title={t.title} context={t.area ?? undefined} description={t.description ?? undefined} />
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </IndexTemplate>
      </div>
    </div>
  )
}
