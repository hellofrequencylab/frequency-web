import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { chemistryOutOf, type ProjectChemistry } from '@/lib/team/project-chemistry'

// TEAM CHEMISTRY ON A PROJECT (Birth Chart Resonance T1, owner 2026-12-17: "Team first"). Platform staff only:
// the page passes it in when the viewer reads /admin/team too. Three plain columns: who is on it and how to ask
// each of them, the project's mix and pairs, and who to bring in. Suggestions only, every name links to the
// teammate's Team profile, and nothing here assigns anyone.
export function ProjectTeamChemistry({ chemistry, scope = 'team' }: { chemistry: ProjectChemistry; scope?: 'team' | 'space' }) {
  const { people, wiring, types, best, stretch, partners } = chemistry
  const space = scope === 'space'
  return (
    <section aria-labelledby="project-team-chemistry" className="rounded-card border border-border bg-surface p-4" data-project-team-chemistry>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="project-team-chemistry" className="text-body font-semibold text-text">
          {space ? 'Chemistry' : 'Team chemistry'}
        </h2>
        {space ? (
          <p className="text-meta text-muted" data-chemistry-space-note>
            From charts people chose to share. Only this Space&apos;s admins see this.
          </p>
        ) : (
          <p className="text-meta text-muted">
            From birth charts teammates shared. Only staff see this.{' '}
            <Link href="/admin/team" className="font-semibold text-primary-strong hover:underline">
              Open Team
            </Link>
          </p>
        )}
      </div>

      <div className="mt-3 grid gap-5 md:grid-cols-3">
        <div data-chemistry-people>
          <h3 className="eyebrow text-muted">How to ask them</h3>
          <ul className="mt-2 space-y-3">
            {people.map((p) => (
              <li key={p.id} className="flex gap-2.5">
                <Avatar src={p.avatarUrl} name={p.name} size="sm" />
                <div className="min-w-0">
                  <Link href={p.href} className="text-body-sm font-semibold text-text hover:underline">
                    {p.name}
                  </Link>
                  {p.reading ? <p className="text-meta text-muted">{p.reading}</p> : null}
                  <p className="mt-0.5 text-body-sm text-text">{p.ask ?? 'No birth chart on file yet. Add one on their Team profile.'}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div data-chemistry-mix>
          <h3 className="eyebrow text-muted">The mix</h3>
          {types.length ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {types.map((t) => (
                <li key={t.type}>
                  <Badge tone="neutral" size="sm">
                    {t.type}: {t.names.join(', ')}
                  </Badge>
                </li>
              ))}
            </ul>
          ) : null}
          {wiring.length ? (
            <ul className="mt-2 space-y-1 text-body-sm text-text">
              {wiring.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body-sm text-muted">The mix shows once two people here have a chart on file.</p>
          )}
          {best ? (
            <p className="mt-3 text-body-sm text-text">
              <span className="font-semibold">Strongest pair: </span>
              <Link href={best.href} className="hover:underline">
                {best.aName} and {best.bName}
              </Link>{' '}
              <span className="text-muted">({chemistryOutOf(best.score)})</span>. {best.line}
            </p>
          ) : null}
          {stretch ? (
            <p className="mt-2 text-body-sm text-text">
              <span className="font-semibold">Watch: </span>
              <Link href={stretch.href} className="hover:underline">
                {stretch.aName} and {stretch.bName}
              </Link>
              . {stretch.line}
            </p>
          ) : null}
        </div>

        <div data-chemistry-partners>
          <h3 className="eyebrow text-muted">{space ? 'Best person to bring in' : 'Best partner to bring in'}</h3>
          {partners.length ? (
            <ul className="mt-2 space-y-3">
              {partners.map((p) => (
                <li key={p.id} className="flex gap-2.5">
                  <Avatar src={p.avatarUrl} name={p.name} size="sm" />
                  <div className="min-w-0">
                    <p className="text-body-sm">
                      <Link href={p.href} className="font-semibold text-text hover:underline">
                        {p.name}
                      </Link>{' '}
                      <span className="text-meta text-muted">{chemistryOutOf(p.score)}</span>
                    </p>
                    <p className="mt-0.5 text-body-sm text-text">{p.line}</p>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-body-sm text-muted">{space ? 'Nobody else on this Space has shared a chart yet.' : 'No other teammate with a chart yet.'}</p>
          )}
        </div>
      </div>
    </section>
  )
}
