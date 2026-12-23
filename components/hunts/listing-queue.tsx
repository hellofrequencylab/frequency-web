import Link from 'next/link'
import { answerListingAction } from '@/app/(main)/hunts/listing-actions'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import type { PublicTrailRow } from '@/lib/hunts/run-store'

const STANDING: Record<PublicTrailRow['listing'], string> = { waiting: 'Waiting for a look', listed: 'On the list', kept_off: 'Kept off the list' }

function Answer({ trail, answer, label }: { trail: PublicTrailRow; answer: 'list' | 'keep_off'; label: string }) {
  return (
    <form action={answerListingAction}>
      <input type="hidden" name="huntId" value={trail.huntId} />
      <input type="hidden" name="versionId" value={trail.versionId} />
      <input type="hidden" name="answer" value={answer} />
      <Button type="submit" size="sm" variant={answer === 'list' ? 'primary' : 'secondary'}>{label}</Button>
    </form>
  )
}

/** LIVE-4806: the public Trails, for the Frequency staff who decide what is on the list. Null is a failed read. */
export function ListingQueue({ trails }: { trails: readonly PublicTrailRow[] | null }) {
  const rows = [...(trails ?? [])].sort((a, b) => Number(b.listing === 'waiting') - Number(a.listing === 'waiting'))
  return (
    <section aria-labelledby="listing-heading" className="mb-10 space-y-3">
      <h2 id="listing-heading" className="text-body font-semibold">The public list</h2>
      <p className="text-body-sm text-muted">Open each Trail before you list it. A new edition comes back here for its own look.</p>
      {trails === null ? (
        <EmptyState variant="error" title="The list is unavailable" description="Try again in a moment." />
      ) : rows.length === 0 ? (
        <EmptyState variant="cleared" title="No public Trails" />
      ) : (
        <ul className="space-y-3">
          {rows.map((t) => (
            <li key={t.huntId} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface p-4">
              <div>
                <Link href={`/play/${encodeURIComponent(t.card.slug)}`} prefetch={false} className="text-body font-medium text-text underline underline-offset-4">{t.card.title}</Link>
                <p className="text-body-sm text-muted">{STANDING[t.listing]}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                {t.listing !== 'listed' && <Answer trail={t} answer="list" label="Put on the list" />}
                {t.listing !== 'kept_off' && <Answer trail={t} answer="keep_off" label={t.listing === 'listed' ? 'Take off the list' : 'Keep off the list'} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
