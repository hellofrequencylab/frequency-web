// THE FREQUENCY RIGHT RAIL (README §3, Members.dc.html right rail). The DAWN rail
// (components/sidebar/right-sidebar.tsx) stays as it is; under SITE_DESIGN === 'frequency' the
// layout mounts this instead, which draws the design's panels first and then keeps every panel the
// platform already had, in the kit's idiom (owner's hybrid rule: design wins on layout and copy,
// real features the design lacks are kept and restyled, never dropped).
//
//   Get started      lib/onboarding/status.ts (replaces DAWN's "Your Quest" next-step card)
//   Stats & streaks  rail-stats.tsx: streak and today's state, the seven-day strip, Zaps, Gems,
//                    rank, practices today, an eight-week activity sparkline (owner, 2026-10-14)
//   Today's goals    adopted practices vs logged today, the Journey lesson or the streak, a plan
//   Your week        the member's own Going / waitlist RSVPs for the seven days from their today.
//                    Only when there is a plan, and only the days that carry one: an empty
//                    seven-row calendar up top was the owner's complaint (2026-10-14)
//   Around you       rail-events-map.tsx: a map door of the events near the member that opens the
//                    Events page's list-plus-map lightbox in place (SCAN-998; not on /events itself)
//   Your Circles     season Zaps among Circle-mates, cooperative, opt-out honoured
//   People to know   lib/people-suggestions.ts
//   ── the platform's own panels, restyled (.fqm-legacy) ──
//   demo notice · the route's page panels (railFor) · Frequency Signature
//   (DAWN's "Your activity" chart is not repeated here: the stats box carries its weekly series as
//   a sparkline and links to /practices, where the full chart lives)
//   Invite a friend · Report a bug
//
// SITE-WIDE, all seven, on purpose. A layout does not re-render on client navigation, so a panel
// keyed to /feed would vanish for anyone who landed elsewhere first and stay for anyone who left the
// Feed: the rail would answer for the page the member first loaded, not the one they are on. The
// design's panels are about the member, not the page, so they ride on every route; the page panels
// below keep the DAWN rail's own route handling.
//
// Every panel is its own Suspense boundary with a null fallback, and a panel with nothing real to
// say renders nothing. The viewer's own stats and goals sit in a `data-rail-member` box (display:
// contents, so the stack's rhythm is unchanged) that a Space's owner console (`?panel=manage`) stands
// down: the rail layout stamps `data-owner-console` and members-shell.css hides the box (SCAN-909).
// No sample numbers, and no Zap rewards on goals or setup.

import { formatTimeShort } from '@/lib/format-date'
import Link from 'next/link'
import { Suspense } from 'react'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import type { DockData } from '@/components/sidebar/game-stats-dock'
import { InvitePanel, PagePanels, SignaturePanel, type CommunityRole } from '@/components/sidebar/right-sidebar'
import { buildGoals, plannedDays, weekPlanCount } from '@/lib/feed/frequency-rail-core'
import { loadLocalBoard, loadPeopleToKnow, loadRailOnboarding, loadYourWeek } from '@/lib/feed/frequency-rail'
import { launchOwnsNextSteps } from '@/lib/launch/box'
import { launchGetStartedCounts, loadPostPublishList } from '@/lib/launch/get-started-io'
import { getInitials } from '@/lib/utils'
import { loadAnonPublicEvents } from '@/lib/feed/anon-feed'
import { BETA_CTA_HREF } from '@/lib/site'
import { AddToggle } from '../shared/toggles'
import { avatarBg } from './avatar'
import { GetStarted } from './get-started'
import { RailEventsMap } from './rail-events-map'
import { RailStats } from './rail-stats'
import { HomeBasePanel, SetupLine, TuneFeedPanel } from './rail-you'
import { ReportBugButton } from './report-bug-button'

type Stats = Promise<DockData | null>

interface FrequencyRightRailProps {
  profileId: string
  role: CommunityRole
  pathname: string
  stats: Stats
}

const n = (v: number) => v.toLocaleString('en-US')

function Face({ url, name, size }: { url: string | null; name: string; size: number }) {
  return (
    <span className="fqm-av" style={{ width: size, height: size, ...avatarBg(url) }} aria-hidden>
      {url ? null : getInitials(name)}
    </span>
  )
}

// ── Get started ─────────────────────────────────────────────────────────────────────────────────

async function GetStartedPanel({ profileId }: { profileId: string }) {
  if (await launchOwnsNextSteps()) return null // the launch box is the list while a launch runs (VLS-11)
  // Once the Spotlight is published the list is the launch overview's own to-do (one list, one set of numbers).
  // After Publish it is one line that opens to the launch overview's own list (SetupLine, rail-you.tsx): the
  // 28-step box at the top of every member page buried the member's week (feed rethink 2026-12-09).
  const published = await loadPostPublishList(profileId)
  if (published) return <SetupLine profileId={profileId} />
  const steps = await loadRailOnboarding(profileId)
  return steps ? <GetStarted steps={steps} /> : null
}

// ── Your week ───────────────────────────────────────────────────────────────────────────────────

async function YourWeekPanel({ profileId, stats, empty }: { profileId: string; stats: Stats; empty?: boolean }) {
  const d = await stats
  const days = plannedDays(await loadYourWeek(profileId, d?.today ?? null))
  // Nothing planned: never seven empty rows. The rail's copy (`empty`) is one line with a way in; the phone copy
  // renders nothing, since the Feed above it already offers this week's picks.
  if (days.length === 0) {
    if (!empty) return null
    return (
      <Link href="/events" className="fqm-rp fqm-week-empty" data-visual-mask="rail-panel">
        <b>Your week</b>
        <small>Nothing planned yet. See what is on this week.</small>
      </Link>
    )
  }
  const count = days.reduce((c, day) => c + day.items.length, 0)
  return (
    <section className="fqm-rp" aria-label="Your week" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <b>Your week</b>
        <span>{count === 1 ? '1 plan' : `${count} plans`}</span>
      </div>
      <div className="fqm-week">
        {days.map((day) => (
          <div key={day.date} className="fqm-day">
            <span className="fqm-day-d">
              <small>{day.dow}</small>
              <b>{day.d}</b>
            </span>
            <span className="fqm-day-items">
              {day.items.map((it) => (
                <Link key={it.eventId} href={it.href}>
                  <i aria-hidden />
                  <span>{it.name}</span>
                  <small>{it.time}</small>
                </Link>
              ))}
            </span>
          </div>
        ))}
      </div>
    </section>
  )
}

// ── Today's goals ───────────────────────────────────────────────────────────────────────────────

async function GoalsPanel({ profileId, stats }: { profileId: string; stats: Stats }) {
  const d = await stats
  if (!d) return null
  const week = await loadYourWeek(profileId, d.today ?? null)
  const goals = buildGoals({
    adopted: d.practices?.adopted ?? 0,
    toLog: d.practices?.toLog ?? 0,
    streak: d.streak,
    lesson: d.arc ? { step: d.arc.step, pct: d.arc.pct } : null,
    plans: weekPlanCount(week),
  })
  const done = goals.filter((g) => g.done).length
  return (
    <section className="fqm-rp fqm-goals" aria-label="Today’s goals" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <h2>Today’s goals</h2>
        <span>
          {done} of {goals.length}
        </span>
      </div>
      {goals.map((g) => (
        <Link key={g.key} href={g.href} className={g.done ? 'fqm-goal done' : 'fqm-goal'}>
          <span className="fqm-goal-t">
            <span>{g.title}</span>
            {g.done ? <FqIcon name="checkin" /> : g.progress ? <small>{g.progress}</small> : null}
          </span>
          <span className="fqm-bar">
            <i style={{ width: `${g.pct}%` }} />
          </span>
        </Link>
      ))}
    </section>
  )
}

// ── The local board ─────────────────────────────────────────────────────────────────────────────

async function BoardPanel({ profileId }: { profileId: string }) {
  const board = await loadLocalBoard(profileId)
  if (!board) return null
  const pct = Math.round((board.contributors / board.members) * 100)
  return (
    <section className="fqm-rp" aria-label="Your Circles this season" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <b>Your Circles this season</b>
        <span>
          {n(board.contributors)} of {n(board.members)}
        </span>
      </div>
      <span className="fqm-bar iri" role="img" aria-label={`${board.contributors} of ${board.members} people in your Circles have earned Zaps this season`}>
        <i style={{ width: `${pct}%` }} />
      </span>
      <div className="fqm-board">
        {board.top.map((e) => (
          <div key={e.id} className={e.me ? 'me' : undefined}>
            <span className="fqm-board-n">{e.n}</span>
            <Face url={e.avatarUrl} name={e.name} size={30} />
            <span className="fqm-grow">{e.me ? 'You' : e.name}</span>
            <small>⚡ {n(e.zaps)}</small>
          </div>
        ))}
      </div>
      <Link href="/crew/leaderboard" className="fqm-rp-foot">
        Local and cooperative. Opt out on the board.
      </Link>
    </section>
  )
}

// ── People to know ──────────────────────────────────────────────────────────────────────────────

async function PeoplePanel({ profileId }: { profileId: string }) {
  const people = await loadPeopleToKnow(profileId)
  if (people.length === 0) return null
  return (
    <section className="fqm-rp" aria-label="People to know" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <b>People to know</b>
      </div>
      {people.map((p) => (
        <div key={p.id} className="fqm-person">
          <Link href={`/people/${p.handle}`} aria-label={p.name}>
            <Face url={p.avatarUrl} name={p.name} size={40} />
          </Link>
          <span className="fqm-grow">
            <Link href={`/people/${p.handle}`}>{p.name}</Link>
            <small>{p.why}</small>
          </span>
          <AddToggle profileId={p.id} name={p.name} initial="none" />
        </div>
      ))}
    </section>
  )
}

// ── The open rail ───────────────────────────────────────────────────────────────────────────────

export function FrequencyRightRail({ profileId, role, pathname, stats }: FrequencyRightRailProps) {
  // THE "YOU" LAYER (owner 2026-12-09, feed rethink): your week, where you are, your game, your setup, your
  // people and how the Feed is tuned, in that order. The Feed's centre column keeps plans and people only.
  const onFeed = pathname === '/feed'
  return (
    <div className="fqm-r-stack">
      <Suspense fallback={null}>
        <YourWeekPanel profileId={profileId} stats={stats} empty />
      </Suspense>
      <Suspense fallback={null}>
        <HomeBasePanel />
      </Suspense>
      {/* The viewer's own standing: stood down on a Space's owner console (`data-rail-member`, SCAN-909).
          The Feed leads with its own daily check-in (stats and today's practices), so both stand down there. */}
      <div data-rail-member="">
        {!onFeed && (
          <Suspense fallback={null}>
            <RailStats profileId={profileId} stats={stats} withActivity={pathname !== '/practices'} />
          </Suspense>
        )}
        {!onFeed && (
          <Suspense fallback={null}>
            <GoalsPanel profileId={profileId} stats={stats} />
          </Suspense>
        )}
      </div>
      <Suspense fallback={null}>
        <GetStartedPanel profileId={profileId} />
      </Suspense>
      <RailEventsMap />
      <Suspense fallback={null}>
        <PeoplePanel profileId={profileId} />
      </Suspense>
      <Suspense fallback={null}>
        <BoardPanel profileId={profileId} />
      </Suspense>
      {onFeed && <TuneFeedPanel />}
      {/* The platform's own panels, kept and restyled (.fqm-legacy in members-shell.css). The page
          panels keep the DAWN rail's one stable boundary (see the note in PagePanels). */}
      <div className="fqm-legacy">
        <Suspense fallback={null}>
          <PagePanels profileId={profileId} role={role} pathname={pathname} />
        </Suspense>
        {!pathname.startsWith('/people/') && (
          <Suspense fallback={null}>
            <SignaturePanel profileId={profileId} />
          </Suspense>
        )}
      </div>
      <div className="fqm-utils">
        <Suspense fallback={null}>
          <InvitePanel profileId={profileId} />
        </Suspense>
        <ReportBugButton />
      </div>
    </div>
  )
}

// ── The phone copy (Feed only) ────────────────────────────────────────────────────────────────
// Under 768px the rail is hidden, so Today's goals, Your week, the local board and People to know
// never reached a phone. The Feed carries this copy after Up next, in the rail's order, and hides it
// at 768px and up where the rail shows (members-shell.css, .fqm-rp-inline). Feed only, not every
// page: every page would grow too long (design handoff, 2026-10-14). The reads are the rail's own
// request-cached loaders, so a full page load adds no query.

export function FrequencyPhonePanels({ profileId, stats }: Pick<FrequencyRightRailProps, 'profileId' | 'stats'>) {
  return (
    <div className="fqm-rp-inline">
      <Suspense fallback={null}>
        <GoalsPanel profileId={profileId} stats={stats} />
      </Suspense>
      <Suspense fallback={null}>
        <YourWeekPanel profileId={profileId} stats={stats} />
      </Suspense>
      <Suspense fallback={null}>
        <BoardPanel profileId={profileId} />
      </Suspense>
      <Suspense fallback={null}>
        <PeoplePanel profileId={profileId} />
      </Suspense>
    </div>
  )
}

// ── The micro rail (76px): one button per panel, a value under each icon ──────────────────────

function MicroItem({ icon, value, tip, sub }: { icon: FqIconName; value: string; tip: string; sub: string }) {
  return (
    <button type="button" className="fqm-rmi" data-fqm-expand="" aria-label={`${tip}, ${sub}. Open the rail`} data-tip={tip} data-tip-sub={sub}>
      <FqIcon name={icon} />
      {value}
    </button>
  )
}

async function MicroGetStarted({ profileId }: { profileId: string }) {
  if (await launchOwnsNextSteps()) return null
  const launched = await launchGetStartedCounts(profileId)
  if (launched) return launched.left === 0 ? null : <MicroItem icon="compass" value={`${launched.done}/${launched.total}`} tip="Get started" sub={`${launched.left} left`} />
  const steps = await loadRailOnboarding(profileId)
  if (!steps) return null
  const done = steps.filter((s) => s.done).length
  const left = steps.length - done
  if (left === 0) return null // gone once every step is done, like the full box
  return <MicroItem icon="compass" value={`${done}/${steps.length}`} tip="Get started" sub={`${left} left`} />
}

async function MicroStats({ stats }: { stats: Stats }) {
  const d = await stats
  if (!d) return null
  const logged = d.last7.length > 0 && d.last7[d.last7.length - 1] === 'done'
  const sub = [logged ? 'Logged today' : 'Not yet today', d.zaps > 0 ? `⚡ ${n(d.zaps)}` : null].filter(Boolean).join(' · ')
  return <MicroItem icon="streak" value={n(d.streak)} tip="Stats and streaks" sub={sub} />
}

async function MicroWeek({ profileId, stats }: { profileId: string; stats: Stats }) {
  const d = await stats
  const count = weekPlanCount(await loadYourWeek(profileId, d?.today ?? null))
  if (count === 0) return null // the panel is gone when nothing is planned, so is its button
  return <MicroItem icon="event" value={String(count)} tip="Your week" sub={count === 1 ? '1 plan' : `${count} plans`} />
}

async function MicroGoals({ profileId, stats }: { profileId: string; stats: Stats }) {
  const d = await stats
  if (!d) return null
  const week = await loadYourWeek(profileId, d.today ?? null)
  const goals = buildGoals({
    adopted: d.practices?.adopted ?? 0,
    toLog: d.practices?.toLog ?? 0,
    streak: d.streak,
    lesson: d.arc ? { step: d.arc.step, pct: d.arc.pct } : null,
    plans: weekPlanCount(week),
  })
  const done = goals.filter((g) => g.done).length
  return <MicroItem icon="goal" value={`${done}/${goals.length}`} tip="Today’s goals" sub={`${done} of ${goals.length} done`} />
}

async function MicroBoard({ profileId }: { profileId: string }) {
  const board = await loadLocalBoard(profileId)
  const me = board?.top.find((e) => e.me)
  if (!board || !me) return null
  return <MicroItem icon="podium" value={`#${me.n}`} tip="Your Circles this season" sub={`⚡ ${n(me.zaps)}`} />
}

async function MicroPeople({ profileId }: { profileId: string }) {
  const people = await loadPeopleToKnow(profileId)
  if (people.length === 0) return null
  return <MicroItem icon="contacts" value={String(people.length)} tip="People to know" sub={people.map((p) => p.name).join(', ')} />
}

export function FrequencyRightMicro({ profileId, stats }: Pick<FrequencyRightRailProps, 'profileId' | 'stats'>) {
  return (
    <>
      <Suspense fallback={null}>
        <MicroGetStarted profileId={profileId} />
      </Suspense>
      <div data-rail-member="">
        <Suspense fallback={null}>
          <MicroStats stats={stats} />
        </Suspense>
        <Suspense fallback={null}>
          <MicroGoals profileId={profileId} stats={stats} />
        </Suspense>
      </div>
      <Suspense fallback={null}>
        <MicroWeek profileId={profileId} stats={stats} />
      </Suspense>
      <Suspense fallback={null}>
        <MicroBoard profileId={profileId} />
      </Suspense>
      <Suspense fallback={null}>
        <MicroPeople profileId={profileId} />
      </Suspense>
    </>
  )
}

// ── The anonymous rail (SCAN-889) ───────────────────────────────────────────────────────────────
// A signed-out visitor reading /feed as Anonymous (lib/nav/anon-feed.ts) gets the same rail in the same
// idiom, with nothing a profile would key: Get started is the three ways in, and Coming up is the public
// events (lib/feed/anon-feed.ts, the cookieless public_events read). No standing, no goals, no Circles,
// no people. Every control on it is account-only and opens the join overlay (anon-join-gate.tsx).

const ANON_STEPS = [
  { key: 'join', label: 'Join Frequency', blurb: 'Free while we are in beta. Post, RSVP and keep a streak.', cta: 'Join free', href: BETA_CTA_HREF, done: false },
  { key: 'circle', label: 'Find your Circle', blurb: 'Small groups near you, meeting around a practice.', cta: 'Browse Circles', href: '/discover/circles', done: false },
  { key: 'event', label: 'Go to an event', blurb: 'Show up once. That is how most people start.', cta: 'See events', href: '/events', done: false },
]

async function AnonComingUp() {
  const events = (await loadAnonPublicEvents().catch(() => [])).slice(0, 4)
  if (events.length === 0) return null
  return (
    <section className="fqm-rp" aria-label="Coming up" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <b>Coming up</b>
        <span>Public events</span>
      </div>
      <div className="fqm-week">
        {events.map((e) => {
          // Event times are stored as UTC wall-clock (formatEventDate), so they read in UTC; the home
          // zone moved a 9am start to 2am (SCAN-911).
          const at = new Date(e.starts_at)
          return (
            <div key={e.id} className="fqm-day">
              <span className="fqm-day-d">
                <small>{at.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short' })}</small>
                <b>{at.toLocaleDateString('en-US', { timeZone: 'UTC', day: 'numeric' })}</b>
              </span>
              <span className="fqm-day-items">
                <Link href={`/events/${e.slug}`}>
                  <i aria-hidden />
                  <span>{e.title}</span>
                  <small>{formatTimeShort(at, 'UTC').replace(' ', '').toLowerCase()}</small>
                </Link>
              </span>
            </div>
          )
        })}
      </div>
    </section>
  )
}

export function FrequencyAnonRightRail() {
  return (
    <div className="fqm-r-stack">
      <GetStarted steps={ANON_STEPS} />
      <Suspense fallback={null}>
        <AnonComingUp />
      </Suspense>
    </div>
  )
}

async function MicroComingUp() {
  const count = (await loadAnonPublicEvents().catch(() => [])).length
  if (count === 0) return null
  return <MicroItem icon="event" value={String(Math.min(count, 4))} tip="Coming up" sub="Public events" />
}

export function FrequencyAnonRightMicro() {
  return (
    <>
      <MicroItem icon="compass" value={`0/${ANON_STEPS.length}`} tip="Get started" sub={`${ANON_STEPS.length} left`} />
      <Suspense fallback={null}>
        <MicroComingUp />
      </Suspense>
    </>
  )
}
