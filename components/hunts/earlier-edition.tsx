import type { OldGrant } from '@/lib/hunts/editions'

// A PLAYER'S EARLIER EDITION (FH-044T): the run they started before the organizer released a newer
// edition, and the rewards they earned before the current one. Read only. It names counts and reward
// titles the player already holds, never a stop's clue or place, so nothing from the newer edition's
// locked stops can leak through it. A run inside its 7 days (owner ruling 2026-11-16) reads as still
// playing and says when the window closes; after that it is a record. No em dashes.

type EarlierRun = {
  standing: 'playing' | 'record'
  editionNo: number
  editionLabel: string | null
  graceEndsAt: string | null
  stopsDone: number
  stopsTotal: number
}

const SOURCE_LINE: Record<OldGrant['source'], string> = {
  edition: 'Earlier edition',
  regulars: 'Regulars hunt',
  qr_campaign: 'QR campaign',
}

function day(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'UTC' })
}

export function EarlierEdition({ run, grants }: { run: EarlierRun | null; grants: readonly OldGrant[] }) {
  if (!run && grants.length === 0) return null
  return (
    <section aria-labelledby="earlier-edition" className="space-y-3 rounded-card border border-border bg-surface p-4">
      <h2 id="earlier-edition" className="text-body font-semibold text-text">From before this edition</h2>
      {run ? (
        <div className="space-y-1">
          <p className="text-body-sm text-text">
            Edition {run.editionNo}
            {run.editionLabel ? ` (${run.editionLabel})` : ''}: {run.stopsDone} of {run.stopsTotal} stops.
          </p>
          <p className="text-body-sm text-muted">
            {run.standing === 'playing' && run.graceEndsAt
              ? `The organizer released a newer edition. Your old codes still count on this run until ${day(run.graceEndsAt)}.`
              : 'This run is a record now. The stops you earned stay yours.'}
          </p>
        </div>
      ) : null}
      {grants.length > 0 ? (
        <ul className="space-y-1 text-body-sm text-muted">
          {grants.map((g) => (
            <li key={`${g.source}:${g.title}:${g.earnedAt}`}>
              <span className="font-semibold text-text">{g.title}</span>. {g.editionNo !== null ? `Edition ${g.editionNo}` : SOURCE_LINE[g.source]}, {day(g.earnedAt)}, {g.state === 'held' ? 'still yours to use' : 'used'}.
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  )
}
