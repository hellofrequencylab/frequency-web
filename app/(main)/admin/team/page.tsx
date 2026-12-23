import Link from 'next/link'
import { UsersRound } from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { ONBOARDING_HOME } from '@/lib/team/onboarding/contract'
import { SectionHeader } from '@/components/ui/section-header'
import { EmptyState } from '@/components/ui/empty-state'
import { StatCard } from '@/components/ui/stat-card'
import { Avatar } from '@/components/ui/avatar'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import { Field, Input } from '@/components/ui/field'
import { chipClasses } from '@/components/ui/chip'
import { formatDateMedium } from '@/lib/format-date'
import { POSITION_SUGGESTIONS, TEAM_GROUPS, groupLabel, matchScore, teamPairHref, teamPersonHref, type TeamCard } from '@/lib/team/team-core'
import { loadTeamBoard, loadTeamSuggestions } from '@/lib/team/team'
import { connectionMap, readShown, supportThisWeek, teamBalance, teamView, teamWiring, toggleShown } from '@/lib/team/dashboard'
import { ConnectionMap } from '@/components/team/connection-map'
import { checkInNeeds, frictionWatch } from '@/lib/team/team-rhythm'
import { readWeekCheckIns } from '@/lib/team/checkins'
import { dayKeyIn } from '@/lib/calendar/day-grid-nav'
import { readTeamAnswers } from '@/lib/team/profile'
import type { TeamProfileAnswers } from '@/lib/team/profile-core'
import { TeamProfileStrip } from '@/components/team/team-profile-face'
import { addTeamMemberAction, removeTeamMemberAction, searchTeamPeopleAction, updateTeamMemberAction } from './actions'
import { TeamWhoPicker } from '@/components/team/team-who-picker'

export const metadata = { title: 'Team · Admin' }

// TEAM (owner 2026-12-13: "Create Team under Projects and make it the dashboard for our staff, volunteers, and
// collaborators ... position, connections, to do and projects"). A rollup of people over what already exists,
// never a second system (owner 2026-11-24, Frequency Space + Console rollup): each person is their CRM record
// with a `team` tag (group + position), their to-dos are crm_tasks, their projects are space_plans they own or
// collaborate on, and their connections are the Spaces they help run, their /build library roles and the
// teammates they share projects with. Every card links back to the person in the CRM.
export const dynamic = 'force-dynamic'

const GROUP_OPTIONS = TEAM_GROUPS.map((g) => ({ value: g.key, label: g.one }))

function PositionInput({ value }: { value?: string }) {
  return <Input name="position" aria-label="Position" defaultValue={value} list="team-positions" maxLength={60} placeholder="Position, like Steward" />
}

function Card({ c, answers }: { c: TeamCard; answers: TeamProfileAnswers | undefined }) {
  return (
    <li className="flex flex-col rounded-card border border-border bg-surface p-4">
      {/* The whole head of the card opens the full profile (owner 2026-12-14: "I should be able to click on a
          profile and see more"). The rest of the card keeps its own links and forms. */}
      <Link
        href={teamPersonHref(c.id)}
        aria-label={`${c.name}, open full profile`}
        className="group -m-2 flex items-start gap-3 rounded-card p-2 transition-colors hover:bg-surface-elevated"
      >
        <Avatar src={c.avatarUrl} name={c.name} size="xl" ring />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold text-text group-hover:text-primary group-hover:underline">{c.name}</span>
          <span className="block truncate text-body-sm text-muted">{c.position || 'No position yet'}</span>
          <span className="mt-1 flex flex-wrap gap-1">
            <Badge tone={c.group === 'operations' ? 'primary' : c.group === 'crew' ? 'success' : 'neutral'} size="sm">{groupLabel(c.group)}</Badge>
            {c.pending && <Badge tone="warning" size="sm">No account yet</Badge>}
            {c.libraryRoles.map((r) => <Badge key={r} size="sm">Library: {r}</Badge>)}
          </span>
        </span>
        <span className="shrink-0 self-center text-body-sm font-semibold text-primary">Full profile</span>
      </Link>

      <div className="mt-4">
        <TeamProfileStrip name={c.name} answers={answers} />
      </div>

      <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
        <div className="rounded-card bg-surface-elevated p-2">
          <dt className="text-meta text-muted">To-dos</dt>
          <dd className="font-semibold text-text">{c.todos.open}{c.todos.overdue > 0 && <span className="text-meta text-danger"> · {c.todos.overdue} late</span>}</dd>
        </div>
        <div className="rounded-card bg-surface-elevated p-2">
          <dt className="text-meta text-muted">Projects</dt>
          <dd className="font-semibold text-text">{c.projects.open}{c.projects.overdue > 0 && <span className="text-meta text-danger"> · {c.projects.overdue} late</span>}</dd>
        </div>
        <div className="rounded-card bg-surface-elevated p-2">
          <dt className="text-meta text-muted">Spaces</dt>
          <dd className="font-semibold text-text">{c.spaces.length}</dd>
        </div>
      </dl>
      {(c.deals.open > 0 || c.deals.todos > 0) && (
        <p className="mt-2 text-meta text-muted">
          Not counted: {c.deals.open} Deals and {c.deals.todos} Deal to-dos, in{' '}
          <Link href="/admin/plans" className="underline underline-offset-2 hover:text-text">Projects</Link>.
        </p>
      )}

      <div className="mt-4 space-y-4 text-body-sm">
        <div>
          <p className="text-meta font-semibold uppercase text-muted">Connections</p>
          {c.spaces.length === 0 && c.worksWith.length === 0 ? <p className="text-muted">No Spaces or shared projects yet.</p> : (
            <div className="mt-1 flex flex-wrap gap-1">
              {c.spaces.map((s) => <Link key={s.slug} href={`/spaces/${s.slug}`} className={chipClasses(false)}>{s.name} · {s.role}</Link>)}
              {c.worksWith.map((w) => <span key={w.id} className={chipClasses(false)}>Works with {w.name}</span>)}
            </div>
          )}
        </div>
      </div>

      <div className="mt-4 text-body-sm">
        <p className="text-meta font-semibold uppercase text-muted">Chart</p>
        {c.humanDesign ? <p className="mt-1 font-semibold text-text">Human Design: {c.humanDesign}</p> : null}
        {c.astro ? <p className="mt-1 text-text">{c.astro}</p> : <p className="mt-1 text-muted">No birth date yet. Add it on their profile, or they add their own on their team profile.</p>}
        {c.chemistry[0] ? (
          <p className="mt-1 text-meta text-muted">
            Best match: {c.chemistry[0].name}, {c.chemistry[0].band ?? `${matchScore(c.chemistry[0].score)} of 100`}
          </p>
        ) : null}
      </div>

      <div className="mt-auto flex flex-wrap items-center gap-3 pt-4 text-body-sm">
        <Link href={teamPersonHref(c.id)} className="font-semibold text-primary hover:underline">Full profile</Link>
        <Link href={c.crmHref} className="text-muted hover:underline">Open in CRM</Link>
        {c.handle && <Link href={`/people/${c.handle}`} className="text-muted hover:underline">Profile</Link>}
        {c.lastSeenAt && <span className="text-meta text-muted">Seen {formatDateMedium(c.lastSeenAt)}</span>}
      </div>
      <details className="mt-3 border-t border-border pt-3">
        <summary className="cursor-pointer text-body-sm text-muted">Edit position</summary>
        <form action={updateTeamMemberAction} className="mt-2 space-y-2">
          <input type="hidden" name="id" value={c.id} />
          <Field label="Group"><Select name="group" defaultValue={c.group} options={GROUP_OPTIONS} /></Field>
          <Field label="Position"><PositionInput value={c.position} /></Field>
          <Button type="submit" size="sm" variant="secondary">Save</Button>
        </form>
      </details>
      {/* Taking someone off is its own deliberate step, never the bottom of the edit panel (owner 2026-12-14:
          a tap meant to close "Edit position" removed a teammate). The server refuses without the tick. */}
      <details className="mt-2">
        <summary className="cursor-pointer text-meta text-muted">Take off the Team</summary>
        <form action={removeTeamMemberAction} className="mt-2 space-y-2 rounded-card bg-danger-bg p-3">
          <input type="hidden" name="id" value={c.id} />
          <Checkbox name="confirm" value="yes" required label={`Yes, take ${c.name} off the Team. ${c.pending ? 'Their CRM contact and birth details are kept.' : 'They stay in the CRM.'}`} />
          <Button type="submit" size="sm" variant="danger">Take off the Team</Button>
        </form>
      </details>
    </li>
  )
}

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ show?: string; group?: string; missing?: string }> }) {
  await requireAdmin('admin')
  const sp = await searchParams
  const now = new Date()
  const { board: full, astro } = await loadTeamBoard(now)
  const [suggestions, answers, checkIns] = await Promise.all([
    loadTeamSuggestions(new Set(full.cards.map((c) => c.id))),
    readTeamAnswers(full.cards.filter((c) => !c.pending).map((c) => c.id)),
    readWeekCheckIns(now),
  ])
  // OPERATIONS FIRST (owner 2026-12-16: "when you go to the team page, it's just operations first. Then we can
  // expand from there"). The whole dashboard (tiles, map, wiring, balance, support, work match, bands) reads
  // only the shown groups; the chips add Crew and Collaborators in. Old ?group= links still land.
  const shown = readShown(sp.show, sp.group)
  const board = teamView(full, shown)
  const cards = board.cards
  const { totals } = board
  const balance = teamBalance(cards)
  const map = connectionMap(board.cards, board.pairs)
  const wiring = teamWiring(board.cards, astro)
  const needs = supportThisWeek(board.cards, astro, dayKeyIn(null, now))
  // FRICTION, EARLY (Birth Chart Resonance T2): a growth pair who share a project with late work, with the pair's
  // first thing to watch and a 15-minute sync. Read before anything slips further.
  const friction = frictionWatch(board.cards, board.pairs)
  // THE WEEKLY CHECK-IN (LIVE-4402): low energy first, then anyone who asked for a hand, ahead of the rest.
  const checkedIn = checkInNeeds(board.cards, checkIns)
  const checkedInCount = checkIns.filter((c) => board.cards.some((x) => x.id === c.profileId)).length
  const ELEMENT_TOKEN = { fire: '--rank-clay', earth: '--rank-olive', air: '--rank-gold', water: '--rank-indigo' } as const
  const BALANCE_TOKENS = ['--rank-indigo', '--rank-jade', '--rank-gold', '--rank-clay', '--rank-olive'] as const

  return (
    <AdminTemplate
      eyebrow="Projects"
      icon={UsersRound}
      title="Team"
      description="Operations first, then Crew, then Collaborators: each person's position, to-dos, projects and connections. Everyone here is a CRM record with a Team tag."
      width="wide"
      actions={
        <span className="flex flex-wrap gap-4">
          <Link href={ONBOARDING_HOME} className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">My onboarding</Link>
          <Link href="/admin/plans" className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Open Projects</Link>
        </span>
      }
    >
      <datalist id="team-positions">{POSITION_SUGGESTIONS.map((p) => <option key={p} value={p} />)}</datalist>

      <nav aria-label="Groups on the dashboard" className="mb-6 flex flex-wrap items-center gap-2">
        <span className="text-body-sm font-semibold text-muted">Showing</span>
        {TEAM_GROUPS.map((g) => {
          const on = shown.includes(g.key)
          return (
            <Link
              key={g.key}
              href={`/admin/team?show=${toggleShown(shown, g.key)}`}
              aria-current={on ? 'true' : undefined}
              aria-label={`${on ? 'Hide' : 'Add'} ${g.label} (${totals.byGroup[g.key]})`}
              className={chipClasses(on)}
            >
              {on ? '' : '+ '}{g.label} · {totals.byGroup[g.key]}
            </Link>
          )
        })}
        {shown.length < TEAM_GROUPS.length && (
          <Link href={`/admin/team?show=${TEAM_GROUPS.map((g) => g.key).join(',')}`} className="text-body-sm font-semibold text-primary underline-offset-4 hover:underline">Show everyone</Link>
        )}
      </nav>

      <div className="mb-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label={shown.length === 1 ? `In ${TEAM_GROUPS.find((g) => g.key === shown[0])!.label}` : 'On the dashboard'} value={totals.people} detail={`${full.totals.people} on the whole team`} />
        <StatCard label="Open to-dos" value={totals.openTodos} detail={totals.overdueTodos > 0 ? `${totals.overdueTodos} past due` : 'None past due'} />
        <StatCard label="Active projects" value={totals.openProjects} detail="Owned or helping" />
        <StatCard label="Could join" value={suggestions.length} detail="Library roles and Frequency Space editors" />
      </div>

      {board.cards.length > 1 ? (
        <section aria-label="The team at a glance" className="mb-10 grid gap-6 lg:grid-cols-[minmax(0,28rem)_1fr]">
          <div className="flex flex-col items-center rounded-card border border-border bg-surface-elevated p-5">
            <h2 className="mb-2 self-start font-display text-lead text-text">Connections</h2>
            <ConnectionMap map={map} />
            <p className="mt-2 self-start text-meta text-muted">Thicker lines work better together. Green is a natural fit, gold a good balance, clay a growth pair.</p>
          </div>
          <div className="flex flex-col gap-6">
            <div className="rounded-card border border-border bg-surface p-5">
              <h2 className="font-display text-lead text-text">How the team is wired</h2>
              {wiring.charted === 0 ? (
                <p className="mt-2 text-body-sm text-muted">Nobody has shared a birth date yet.</p>
              ) : (
                <>
                  <p className="text-meta text-muted">From {wiring.charted} of {board.cards.length} charts.</p>
                  {wiring.types.length > 0 ? (
                    <ul className="mt-3 flex flex-wrap gap-2">
                      {wiring.types.map((t) => (
                        <li key={t.type} className="rounded-card bg-primary-bg px-3 py-2 text-body-sm">
                          <span className="font-semibold text-text">{t.names.length} {t.type}{t.names.length === 1 ? '' : 's'}</span>
                          <span className="block text-meta text-muted">{t.role}: {t.names.join(', ')}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <div className="mt-4 flex h-3 overflow-hidden rounded-full" aria-hidden>
                    {wiring.elements.filter((e) => e.count > 0).map((e) => (
                      <span key={e.element} style={{ flexGrow: e.count, background: `var(${ELEMENT_TOKEN[e.element]})` }} />
                    ))}
                  </div>
                  <p className="mt-1 text-meta text-muted">{wiring.elements.map((e) => `${Math.round(e.share * 100)}% ${e.element}`).join(' · ')}</p>
                  <ul className="mt-3 space-y-1 text-body-sm text-text">{wiring.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                </>
              )}
            </div>
            <div className="rounded-card border border-border bg-surface p-5">
              <h2 className="font-display text-lead text-text">Balance</h2>
              <p className="text-meta text-muted">Who carries the open to-dos and active projects, side by side.</p>
              {balance.every((b) => b.share === 0) ? (
                <p className="mt-2 text-body-sm text-muted">Nothing open right now.</p>
              ) : (
                <>
                  <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-pill" aria-hidden>
                    {balance.filter((b) => b.share > 0).map((b, i) => (
                      <span key={b.id} style={{ flexGrow: b.share, background: `var(${BALANCE_TOKENS[i % BALANCE_TOKENS.length]})` }} />
                    ))}
                  </div>
                  <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                    {balance.map((b, i) => (
                      <li key={b.id} className="flex items-center gap-2 text-body-sm">
                        <span aria-hidden className="size-2.5 shrink-0 rounded-pill" style={{ background: `var(${BALANCE_TOKENS[i % BALANCE_TOKENS.length]})` }} />
                        <span className="font-semibold text-text">{b.name}</span>
                        <span className="text-muted">{Math.round(b.share * 100)}% · {b.todos} to-dos, {b.projects} projects</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
            <div className="rounded-card border border-border bg-surface p-5">
              <h2 className="font-display text-lead text-text">Support this week</h2>
              <p className="text-meta text-muted" data-team-checkins>{checkedInCount} of {board.cards.filter((c) => !c.pending).length} checked in this week.</p>
              {checkedIn.length > 0 ? (
                <ul className="mt-2 divide-y divide-border" aria-label="From this week's check-ins">
                  {checkedIn.map((n) => (
                    <li key={`checkin:${n.id}`} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                      <span className="text-text">{n.text}</span>
                      <Link href={teamPersonHref(n.id)} className="shrink-0 font-semibold text-primary hover:underline" aria-label={`Open ${n.name}'s profile`}>Open</Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {friction.length > 0 ? (
                <ul className="mt-2 divide-y divide-border" aria-label="Pairs to sync" data-team-friction>
                  {friction.map((f) => (
                    <li key={`${f.a}:${f.b}`} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                      <span className="text-text">{f.text}</span>
                      <Link href={f.href} className="shrink-0 font-semibold text-primary hover:underline" aria-label={`Open ${f.aName} and ${f.bName}'s work match`}>Open</Link>
                    </li>
                  ))}
                </ul>
              ) : null}
              {needs.length === 0 ? (
                friction.length === 0 && checkedIn.length === 0 ? <p className="mt-2 text-body-sm text-muted">Nothing needs a hand right now.</p> : null
              ) : (
                <ul className="mt-2 divide-y divide-border">
                  {needs.map((n) => (
                    <li key={`${n.id}:${n.kind}`} className="flex items-center justify-between gap-3 py-2 text-body-sm">
                      <span className="text-text">{n.text}</span>
                      <Link href={teamPersonHref(n.id)} className="shrink-0 font-semibold text-primary hover:underline" aria-label={`Open ${n.name}'s profile`}>Open</Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </section>
      ) : null}

      <section className="mb-10">
        {cards.length === 0 ? (
          <EmptyState
            icon={UsersRound}
            title={full.cards.length ? 'Nobody in these groups yet' : 'Nobody is on the Team yet'}
            description="Add someone below: start typing a name, @handle or email and pick them from the list. They stay one person in the CRM; the Team tag just puts them on this board."
          />
        ) : (
          // The operational map (owner 2026-12-16): one band per shown group, Operations up front, then Crew,
          // then Collaborators. An empty group still shows its band so the shape of the team reads at a glance.
          <div className="flex flex-col gap-8">
            {TEAM_GROUPS.filter((g) => shown.includes(g.key)).map((g) => {
              const inGroup = cards.filter((c) => c.group === g.key)
              return (
                <section key={g.key} aria-labelledby={`team-group-${g.key}`}>
                  <div className="mb-3 flex flex-wrap items-baseline gap-x-3">
                    <h2 id={`team-group-${g.key}`} className="font-display text-lead text-text">{g.label} · {inGroup.length}</h2>
                    <p className="text-body-sm text-muted">{g.blurb}</p>
                  </div>
                  {inGroup.length === 0 ? (
                    <p className="rounded-card border border-dashed border-border p-4 text-body-sm text-muted">Nobody in {g.label} yet.</p>
                  ) : (
                    <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{inGroup.map((c) => <Card key={c.id} c={c} answers={answers.get(c.id)} />)}</ul>
                  )}
                </section>
              )
            })}
          </div>
        )}
      </section>

      {board.pairs.length > 0 && (
        <section className="mb-10">
          <SectionHeader title="Work match" count={board.pairs.length} />
          <p className="mb-3 text-body-sm text-muted">
            Every pair on the team, read across astrology (no Venus or Mars), the North Node, Human Design and the Chinese year. Only people who
            opted into astrology are read.
          </p>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {board.pairs.slice(0, 12).map((p) => (
              <li key={`${p.a}:${p.b}`}>
                <Link
                  href={teamPairHref(p.a, p.b)}
                  className="group flex h-full flex-col rounded-card border border-border bg-surface p-4 transition-colors hover:border-border-strong hover:bg-surface-elevated"
                >
                <div className="flex items-start justify-between gap-3">
                  <p className="min-w-0 font-semibold text-text">
                    {p.aName} <span className="font-normal text-muted">and</span> {p.bName}
                  </p>
                  <span className="shrink-0 text-right">
                    <span className="block font-display text-lead text-primary-strong">{matchScore(p.score)}</span>
                    <span className="block text-meta text-muted">of 100</span>
                  </span>
                </div>
                {p.band ? (
                  <div className="mt-1">
                    <Badge tone={p.band === 'natural fit' ? 'success' : p.band === 'growth pair' ? 'warning' : 'primary'} size="sm">{p.band}</Badge>
                  </div>
                ) : null}
                <p className="mt-2 text-body-sm text-text">{p.reason}</p>
                {p.strengths.length > 1 && (
                  <ul className="mt-2 space-y-1 text-meta text-text">
                    {p.strengths.slice(1, 3).map((t) => <li key={t}>+ {t}</li>)}
                  </ul>
                )}
                {p.watch.length > 0 && <p className="mt-2 text-meta text-muted">Watch: {p.watch[0]}</p>}
                <span className="mt-auto pt-3 text-body-sm font-semibold text-primary group-hover:underline">See the full match</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mb-10">
        <SectionHeader title="Add someone" />
        {sp.missing && <p className="mb-3 text-body-sm text-danger">Could not add {sp.missing}. Try their @handle, or an email address (someone with no account yet joins as their CRM contact, and nobody emails them).</p>}
        <form action={addTeamMemberAction} className="flex flex-wrap items-end gap-2 rounded-card border border-border bg-surface p-4">
          <TeamWhoPicker search={searchTeamPeopleAction} />
          <Field label="Group"><Select name="group" defaultValue="operations" options={GROUP_OPTIONS} /></Field>
          <Field label="Position"><PositionInput /></Field>
          <Button type="submit" size="sm">Add to Team</Button>
        </form>
      </section>

      {suggestions.length > 0 && (
        <section>
          <SectionHeader title="Looks like team" count={suggestions.length} />
          <ul className="divide-y divide-border rounded-card border border-border bg-surface">
            {suggestions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <div className="flex min-w-0 items-center gap-3">
                  <Avatar src={s.avatarUrl} name={s.name} size="sm" />
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-text">{s.name}</p>
                    <p className="text-meta text-muted">{s.why}</p>
                  </div>
                </div>
                <form action={updateTeamMemberAction} className="flex flex-wrap items-center gap-2">
                  <input type="hidden" name="id" value={s.id} />
                  <Select name="group" defaultValue="collaborator" options={GROUP_OPTIONS} aria-label={`Group for ${s.name}`} />
                  <Button type="submit" size="sm" variant="secondary">Add</Button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </AdminTemplate>
  )
}
