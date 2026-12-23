import Link from 'next/link'
import { UsersRound } from 'lucide-react'
import { TemplateHeaderArt } from '@/components/circles/template-art'
import { buttonClasses } from '@/components/ui/button'
import { listSpaceCirclesWithRuns } from '@/lib/circles/store'
import { academySpace, academyStarters } from '@/lib/programs/academy'
import { HOUSE_PROGRAMS, homeCircleHref, starterHref } from '@/lib/programs/house-programs'
import { listManagedSpaces } from '@/lib/spaces/managed'
import { AdoptButton } from './adopt-button'

export async function Programs({ profileId, spaceSlug }: { profileId: string; spaceSlug?: string }) {
  const [spaces, starters, selected] = await Promise.all([
    listManagedSpaces().catch(() => []),
    academyStarters().catch(() => []),
    spaceSlug ? academySpace(profileId, spaceSlug).catch(() => null) : null,
  ])
  const circles = selected ? await listSpaceCirclesWithRuns(selected.id).catch(() => []) : []
  const active = circles.filter((c) => c.space_id === selected?.id && c.run && ['active', 'forming'].includes(c.status))

  return (
    <section id="programs" aria-labelledby="program-heading" className="scroll-mt-24 space-y-4">
      <div>
        <h2 id="program-heading" className="text-card-title font-bold text-text">Frequency Programs</h2>
        <p className="mt-1 text-body-sm text-muted">
          Visit a home Circle to learn the format. Open a Starter to lead a Circle of your own.
        </p>
      </div>
      {spaces.length > 0 && (
        <nav aria-label="Start a Circle for" className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-body-sm font-semibold">Start for</span>
          <Link href="/academy#programs" aria-current={!spaceSlug ? 'page' : undefined}
            className={buttonClasses(!spaceSlug ? 'primary' : 'secondary', 'sm')}>Myself</Link>
          {spaces.map((s) => (
            <Link key={s.id} href={`/academy?space=${encodeURIComponent(s.slug)}#programs`}
              aria-current={selected?.id === s.id ? 'page' : undefined}
              className={buttonClasses(selected?.id === s.id ? 'primary' : 'secondary', 'sm')}>
              {s.name}
            </Link>
          ))}
        </nav>
      )}
      {spaceSlug && !selected && (
        <p role="alert" className="text-body-sm text-muted">
          Programs are unavailable for that Space. <Link href="/academy#programs" className="font-semibold underline">Return to personal Starters</Link>
        </p>
      )}
      {selected && (
        <div className="space-y-3 rounded-card border border-border bg-primary-bg p-5">
          <h3 className="flex items-center gap-2 font-semibold text-text">
            <UsersRound aria-hidden className="h-5 w-5" /> {selected.name}
          </h3>
          <p className="text-body-sm text-text">
            A private draft starts with the format and you as Host. Edit it, publish it and invite your people.
            Start a Journey Run in Circles when your group is ready. Chapter links are separate.
          </p>
          <div className="flex flex-wrap gap-x-5 gap-y-2 text-body-sm font-semibold text-primary-strong">
            <Link className="hover:underline" href={`/spaces/${selected.slug}/manage/circles`}>Circles and Runs</Link>
            <Link className="hover:underline" href={`/spaces/${selected.slug}/journeys`}>Space Journeys</Link>
            <Link className="hover:underline" href={`/spaces/${selected.slug}/settings/program`}>Program and Chapters</Link>
            <Link className="hover:underline" href={`/spaces/${selected.slug}/partners`}>Partners</Link>
          </div>
          {active.map((c) => (
            <Link key={c.id} href={`/circles/${c.slug}`} className="block text-body-sm hover:underline">
              {c.name} is running {c.run?.journeyTitle}
            </Link>
          ))}
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {HOUSE_PROGRAMS.map((program) => {
          const starter = starters.find((s) => s.slug === program.starterSlug)
          return (
            <article key={program.channelSlug} className="flex flex-col overflow-hidden rounded-card border border-border bg-surface lift-1">
              {starter && (
                <div aria-hidden className="h-28 overflow-hidden bg-primary-bg">
                  <TemplateHeaderArt slug={starter.slug} primaryPillar={starter.primaryPillar} />
                </div>
              )}
              <div className="flex flex-1 flex-col gap-2 p-5">
                <h3 className="text-body font-semibold text-text">{program.name}</h3>
                <p className="mb-2 flex-1 text-body-sm text-muted">{starter?.oneLiner || `Frequency’s ${program.kind} Circle`}</p>
                <div className="flex flex-wrap items-center gap-3">
                  <Link className="text-body-sm font-semibold text-primary-strong hover:underline"
                    href={homeCircleHref(program, 'member')} aria-label={`Visit the ${program.name} home Circle`}>Home Circle</Link>
                  {starter && !spaceSlug && (
                    <Link className={buttonClasses('secondary', 'sm')} href={starterHref(program)}
                      aria-label={`Open the ${program.name} Starter`}>Open Starter</Link>
                  )}
                  {starter && selected && (
                    <AdoptButton key={selected.id} space={selected.slug} starter={starter.slug} name={program.name} />
                  )}
                </div>
              </div>
            </article>
          )
        })}
      </div>
    </section>
  )
}
