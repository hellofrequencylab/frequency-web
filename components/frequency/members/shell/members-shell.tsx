import { DraftsCount } from './drafts-count'
import { journeyV3Enabled } from '@/lib/journeys/v3'
// THE FREQUENCY MEMBER SHELL (design_handoff/frequency/templates/members: shell.js, app.css and the
// Feed prototype Members.dc.html). The active chrome for signed-in member pages, selected by
// app/(main)/layout.tsx. The legacy DAWN AppShell has been retired.
//
//   kit root  <div data-kit="members" data-area="…">   (kit-root.tsx; area from the route)
//     skip link, background wash, the ambient glows + grain (ambient.tsx, the kit's .fq-amb)
//     header    the kit's .ap-hdr: wordmark, section pill + .ap-mega menu, search, messages,
//               notifications and Zap (.ap-sheets), avatar
//     banner    the announcement bar slot, unchanged
//     rail grid left rail · <main id="main"> · right rail, resizable and collapsible (rail-layout.tsx)
//     footer    the mega footer: the site index, the legal row, the calls to action (LIVE-1030)
//     toast     the kit's .ap-toast host
//
// A Server Component. The client islands are the header, the rail geometry, the two rail tabs, the kit
// root and the toast host; everything they show is rendered here from the data the layout already
// reads (viewer, counts, My Frequency, the game stats, railFor), and nothing is sample data.

import Link from 'next/link'
import { Suspense } from 'react'
import { FqIcon } from '@/components/frequency/icon'
import { MindlessProvider } from '@/components/on-air/mindless'
import { MovementProvider } from '@/components/on-air/movement'
import type { DockData } from '@/components/sidebar/game-stats-dock'
import type { CommunityRole } from '@/components/sidebar/right-sidebar'
import type { MyFrequency } from '@/lib/nav/my-frequency'
import type { ChromeOverrides } from '@/lib/layout/page-chrome'
import type { AppOverrides } from '@/lib/apps/overrides'
import type { Capability } from '@/lib/core/capabilities'
import type { WebRole } from '@/lib/core/roles'
import type { StaffRole } from '@/lib/staff'
import { RANK_LABELS } from '@/lib/season-ranks'
import { getInitials } from '@/lib/utils'
import { CircleMark } from './circle-mark'
import { MembersKitRoot } from './kit-root'
import { FqHeader } from './header'
import { loadLaunchBox } from '@/lib/launch/box'
import { launchSystemEnabled } from '@/lib/launch/enabled'
import type { AccountToolsProps } from './account-tools'
import { FqAmbient } from './ambient'
import { FqRailLayout } from './rail-layout'
import { RailVaultTab, RailYouTab } from './rail-tabs'
import { FqToastHost } from './toast-host'
import {
  FQ_ACCOUNT_MENU,
  FQ_SHORTCUTS,
  FQ_WORK_GROUP_ICON,
  FQ_WORK_MENU,
  liftTopGroups,
  canShow,
  groupRows,
  type FqMenuRow,
  type FqMenuViewer,
} from './nav'
import type { AvailableContext } from '@/lib/context/operator-context'
import { meetsAccess } from '@/lib/nav-areas'
import { SELECTABLE_SKINS } from '@/lib/theme/skins'
import { avatarBg } from './avatar'
import { BETA_CTA_HREF } from '@/lib/site'
import { FqMegaFooter } from '@/components/frequency/shared/mega-footer'
import { visibleFooterColumns } from '@/lib/nav/footer-access'
import type { AccessLevel } from '@/lib/core/access-matrix'

type Stats = Promise<DockData | null>

interface FrequencyMembersShellProps {
  accountTools?: AccountToolsProps
  profile: { id: string; display_name: string; handle: string; avatar_url: string | null; community_role?: string | null }
  previewVisitor: boolean
  /** Holds Crew (the paid tier), for the "Crew" mark beside the rank. */
  crew: boolean
  /** The viewer's game stats (zaps, gems, streak, rank, current Journey), resolved behind Suspense. */
  stats: Stats
  /** The right rail's open face (right-rail.tsx: the design's panels, then the platform's own). */
  sidebar: React.ReactNode
  /** The right rail's 76px face (right-rail.tsx FrequencyRightMicro): one button per panel. */
  sidebarMicro: React.ReactNode
  banner: React.ReactNode
  unreadCount: number
  messagesUnread: number
  navAccess?: Record<string, string>
  myFrequency: MyFrequency | null
  operatesSpaces: boolean
  staffRole: StaffRole | null
  webRole: WebRole
  caps: Capability[]
  appOverrides?: AppOverrides
  chromeOverrides?: ChromeOverrides
  /** The operator contexts (resolveOperatorContext): one per Space run, plus Admin for staff. */
  availableContexts: AvailableContext[]
  /** The member's skin (Settings, Appearance), for the account menu's theme control. */
  skin: string
  /** A signed-out visitor reading the Feed as the "Anonymous" stand-in (SCAN-889, lib/nav/anon-feed.ts):
   *  no profile page to link, no handle, no Settings. The layout passes a stand-in profile and no stats. */
  anonymous?: boolean
  children: React.ReactNode
}

function Avatar({ url, name, size }: { url: string | null; name: string; size: number }) {
  return (
    <span className="fqm-av" style={{ width: size, height: size, ...avatarBg(url) }} aria-hidden>
      {url ? null : getInitials(name)}
    </span>
  )
}

/** Renders from the stats once they resolve; nothing when they fail. */
async function WithStats({ stats, children }: { stats: Stats; children: (d: DockData) => React.ReactNode }) {
  const d = await stats
  return d ? <>{children(d)}</> : null
}

function rankOf(d: DockData): string | null {
  return d.rank ? RANK_LABELS[d.rank] : null
}

const n = (v: number) => v.toLocaleString('en-US')

/** The Vault panel's body (Members.dc.html, 2026-10-14 export): Season standing with the rank chip.
 *  The export also drew Your practices, the seven-day streak and the rank bar here; those now ride at
 *  the top of the open right rail in Stats and streaks (rail-stats.tsx, owner 2026-10-14), so the
 *  Vault keeps to what it is for: standing, the freeze and the store. The tab face still carries
 *  streak, Zaps and Gems at rest, for the folded rail. */
function VaultStanding({ d }: { d: DockData }) {
  const rank = rankOf(d)
  return (
    <>
      <div className="fqm-vault-sec">
        <span className="k">Season standing</span>
        {rank && (
          <span className="fqm-vault-chip">
            <FqIcon name="standing" />
            {rank}
          </span>
        )}
      </div>
      <Link href="/crew" className="fqm-vault-link">
        See your Quest
      </Link>
    </>
  )
}

/** The phone drawer's standing strip: the three numbers the Vault tab carries on a desktop (whose
 *  rails a phone does not show), each a door into the Vault. */
function DrawerStanding({ d }: { d: DockData }) {
  return (
    <Link href="/crew/store" className="fqm-standing" aria-label={`The Vault: ${n(d.streak)} day streak, ${n(d.zaps)} Zaps, ${n(d.vaultGems)} Gems`}>
      <span data-tone="sun">
        <FqIcon name="streak" />
        <b>{n(d.streak)}</b>
        <small>Streak</small>
      </span>
      <span data-tone="ink">
        <FqIcon name="zap" />
        <b>{n(d.zaps)}</b>
        <small>Zaps</small>
      </span>
      <span data-tone="aqua">
        <FqIcon name="gem" />
        <b>{n(d.vaultGems)}</b>
        <small>Gems</small>
      </span>
    </Link>
  )
}

/** The phone drawer's head: the standing strip, then the Journey in progress (the left rail's Keep
 *  learning card, which a phone does not show). */
function DrawerHead({ d }: { d: DockData }) {
  return (
    <>
      <DrawerStanding d={d} />
      {d.arc && (
        <Link href="/journeys" className="fqm-learn fqm-drawer-learn">
          <span className="rl-h">Keep learning</span>
          <b>{d.arc.chain}</b>
          <span className="fqm-bar">
            <i style={{ width: `${d.arc.pct}%` }} />
          </span>
          <small>
            {d.arc.pct}% · {d.arc.step}
          </small>
        </Link>
      )}
    </>
  )
}

export function FrequencyMembersShell(props: FrequencyMembersShellProps) {
  // The rebuilt Journey views (lib/journeys/v3.ts): staff always, members once JOURNEY_V3 is on.
  const journeyV3 = journeyV3Enabled(props.webRole)
  const { profile, crew, stats, navAccess, myFrequency } = props
  // The Anonymous stand-in has no profile page: its "you" links point at joining (and the join overlay
  // intercepts them before they navigate, components/frequency/members/feed/anon-join-gate.tsx).
  const profileHref = props.anonymous ? BETA_CTA_HREF : `/people/${profile.handle}`
  const role = (profile.community_role ?? 'member') as CommunityRole
  const gateRole: CommunityRole | null = props.previewVisitor ? null : role
  const circles = myFrequency?.circles ?? []
  const shortcuts = FQ_SHORTCUTS.filter((s) => canShow(s, navAccess))
  const badgeFor = (b?: 'messages' | 'notifications') =>
    b === 'messages' ? props.messagesUnread : b === 'notifications' ? Math.max(0, props.unreadCount) : 0

  // ── The avatar menu and the rail-foot work menu (nav.ts, the framework's canon) ────────────────
  const menuViewer: FqMenuViewer = {
    navAccess,
    operatesSpaces: props.operatesSpaces,
    // DAWN's `minAccess: 'host'` rows, on the view-as role.
    host: meetsAccess('host', gateRole),
    // The Anonymous Feed stand-in and a visitor preview gate as a signed-out visitor: no create or
    // drafts rows (SCAN-912).
    signedIn: !props.anonymous && !props.previewVisitor,
  }
  const accountGroups = groupRows(FQ_ACCOUNT_MENU, menuViewer, profileHref, { drafts: myFrequency?.drafts })
  // Bottom left: each Space the member runs, straight into its console, then the work rows.
  const spaceRows: FqMenuRow[] = props.availableContexts.flatMap((c) =>
    c.kind === 'operator' ? [{ group: 'Your Spaces', label: c.label, href: c.href, icon: 'space' as const }] : [],
  )
  const allWorkGroups = groupRows([...spaceRows, ...FQ_WORK_MENU], menuViewer, profileHref, { drafts: myFrequency?.drafts })
  // Your Space and Create ride the rail's top (owner, 2026-11-17); Creator Lab, Leadership and Admin
  // ride the You pop-up at the rail's foot (owner, 2026-12-04).
  const { door: spaceDoor, create: createGroup, rest: workGroups } = liftTopGroups(allWorkGroups)
  const createFirst = createGroup?.rows[0]
  const skins = SELECTABLE_SKINS.map((s) => ({ id: s.id, label: s.label }))

  // ── Left rail ────────────────────────────────────────────────────────────────────────────────────
  const leftFull = (
    <div className="fqm-l-full">
      {/* No avatar + name block up here (owner, 2026-10-14, SCAN-882): the member is already in the
          header's avatar and in the You card at the foot of this rail. The shortcuts open the rail. */}
      {createGroup && (
        <details className="fqm-create">
          <summary>
            <FqIcon name="plus" />
            <span>Create</span>
          </summary>
          <div className="fqm-create-menu">
            {createGroup.rows.map((r) => (
              <Link key={r.key} href={r.href ?? '#'} className="rl-row">
                <FqIcon name={r.icon} />
                <span>{r.label}</span>
              </Link>
            ))}
          </div>
        </details>
      )}
      <nav className="fqm-sc" aria-label="Shortcuts">
        {spaceDoor && (
          <Link href={spaceDoor.href} className="fqm-door">
            <FqIcon name="space" />
            <span>{spaceDoor.label}</span>
          </Link>
        )}
        {shortcuts.map((s) => {
          const count = badgeFor(s.badge)
          return (
            <Link key={s.label} href={s.href}>
              <FqIcon name={s.icon} />
              <span>{s.label}</span>
              {count > 0 && <small aria-label={`${count} new`}>{count}</small>}
            </Link>
          )
        })}
      </nav>
      {circles.length > 0 && (
        <div className="fqm-group">
          <span className="fqm-group-h">Your Circles</span>
          {circles.slice(0, 5).map((c) => (
            <Link key={c.key} href={c.href} className="fqm-circle">
              <span className="fqm-circle-orb" data-live={c.notices > 0 ? '' : undefined} aria-hidden>
                <CircleMark label={c.label} image={c.image} />
              </span>
              <span className="fqm-grow">
                <b>{c.label}</b>
                {c.notices > 0 && <small>{c.notices} new</small>}
              </span>
            </Link>
          ))}
        </div>
      )}
      <Suspense fallback={null}>
        <WithStats stats={stats}>
          {(d) =>
            d.arc ? (
              <Link href="/journeys" className="fqm-learn">
                <span className="fqm-group-h">Keep learning</span>
                <b>{d.arc.chain}</b>
                <span className="fqm-bar">
                  <i style={{ width: `${d.arc.pct}%` }} />
                </span>
                <small>
                  {d.arc.pct}% · {d.arc.step}
                </small>
              </Link>
            ) : null
          }
        </WithStats>
      </Suspense>
    </div>
  )

  const leftMicro = (
    <>
      {/* The folded face drops the avatar at its top too (SCAN-882): the You tab below carries it. */}
      <nav aria-label="Shortcuts">
        {createFirst?.href && (
          <Link href={createFirst.href} className="fqm-mi" aria-label="Create" data-tip="Create" data-tip-sub={createFirst.label}>
            <FqIcon name="plus" />
          </Link>
        )}
        {spaceDoor && (
          <Link href={spaceDoor.href} className="fqm-mi" aria-label={spaceDoor.label} data-tip={spaceDoor.label}>
            <FqIcon name="space" />
          </Link>
        )}
        {shortcuts.map((s) => {
          const count = badgeFor(s.badge)
          return (
            <Link key={s.label} href={s.href} className="fqm-mi" aria-label={s.label} data-tip={s.label} data-tip-sub={count > 0 ? `${count} new` : ''}>
              <FqIcon name={s.icon} />
              {count > 0 && <i />}
            </Link>
          )
        })}
      </nav>
      {circles.length > 0 && <span className="fqm-divider" aria-hidden />}
      {circles.slice(0, 5).map((c) => (
        <Link key={c.key} href={c.href} className="fqm-circle-orb" data-live={c.notices > 0 ? '' : undefined} aria-label={c.label} data-tip={c.label} data-tip-sub={c.notices > 0 ? `${c.notices} new` : ''}>
          <CircleMark label={c.label} image={c.image} />
        </Link>
      ))}
      <Suspense fallback={null}>
        <WithStats stats={stats}>
          {(d) =>
            d.arc ? (
              <Link href="/journeys" className="fqm-ring" style={{ '--p': d.arc.pct } as React.CSSProperties} aria-label={`${d.arc.chain}, ${d.arc.pct}% done`} data-tip={d.arc.chain} data-tip-sub={`${d.arc.pct}% · ${d.arc.step}`}>
                <span>
                  <FqIcon name="program" />
                </span>
              </Link>
            ) : null
          }
        </WithStats>
      </Suspense>
    </>
  )

  const standingLine = (
    <Suspense fallback={crew ? 'Crew' : null}>
      <WithStats stats={stats}>{(d) => [rankOf(d), crew ? 'Crew' : null].filter(Boolean).join(' · ')}</WithStats>
    </Suspense>
  )

  const youPanel = (
    <>
      <Link href={profileHref} className="fqm-you-head">
        <Avatar url={profile.avatar_url} name={profile.display_name} size={46} />
        <span>
          <b>{profile.display_name}</b>
          <small>
            <Suspense fallback={null}>
              <WithStats stats={stats}>{(d) => (rankOf(d) ? `${rankOf(d)} · ` : '')}</WithStats>
            </Suspense>
            {crew && (
              <>
                <span className="fq-iri-text on-light">Crew</span>
                {' · '}
              </>
            )}
            {props.anonymous ? 'Not signed in' : `@${profile.handle}`}
          </small>
        </span>
      </Link>
      {/* The role doors (owner, 2026-12-04: "make the left menu simpler by listing Creator Lab, Leadership
          and Admin Console in the pop up on the bottom left"). Each is drawn only for the roles that hold
          it; Your Spaces and Create stay at the rail's top. */}
      {workGroups.length > 0 && (
        <nav className="fqm-work" aria-label="Your work">
          {workGroups.flatMap((g) =>
            g.rows.map((r) => (
              <Link key={r.key} href={r.href ?? '#'} className="rl-row">
                <FqIcon name={FQ_WORK_GROUP_ICON[g.label] ?? 'more'} />
                <span>{r.label}</span>
                <DraftsCount href={r.href} count={r.count} />
              </Link>
            )),
          )}
        </nav>
      )}
      {/* The critical doors first, then the full map (LIVE-1011, owner 2026-10-19: "add critical links like
          Home | Account | Etc before Site Map"). Signed-out stand-ins get no Account door. */}
      <nav className="fqm-you-foot" aria-label="Quick links">
        <Link href="/feed">Home</Link>
        {!props.anonymous && <Link href="/settings">Account</Link>}
        <Link href="/inbox">Inbox</Link>
        <Link href="/help">Help</Link>
        {/* The business pages stay one click away for everyone signed in (owner, 2026-11-03). */}
        <Link href="/about">About</Link>
        <Link href="/pricing">Pricing</Link>
        <Link href="/guidelines">Guidelines</Link>
        <Link href="/site-map">Site map</Link>
      </nav>
    </>
  )

  const leftTab = (
    <RailYouTab
      label={`You, ${profile.display_name}`}
      face={
        <>
          <Avatar url={profile.avatar_url} name={profile.display_name} size={34} />
          <span>
            <span>You</span>
            <small>{standingLine}</small>
          </span>
        </>
      }
      microFace={<Avatar url={profile.avatar_url} name={profile.display_name} size={34} />}
      panel={youPanel}
    />
  )

  // ── Right rail ───────────────────────────────────────────────────────────────────────────────────
  // Both faces come from right-rail.tsx through the layout: the open face draws the design's panels
  // (Get started, Stats and streaks, Today's goals, Your week, the local board, People to know) and then the platform's
  // own, restyled; the micro face is one button per panel. The tab carries the standing.
  const rightTab = (
    <RailVaultTab
      label="The Vault"
      face={
        <Suspense fallback={<span>The Vault</span>}>
          <WithStats stats={stats}>
            {(d) => (
              <>
                <span>
                  <span className="fqm-live-dot fq-breathe" aria-hidden />
                  {n(d.streak)}
                </span>
                <span>⚡ {n(d.zaps)}</span>
                <span>💎 {n(d.vaultGems)}</span>
              </>
            )}
          </WithStats>
        </Suspense>
      }
      microFace={
        <Suspense fallback={<span>⚡</span>}>
          <WithStats stats={stats}>{(d) => <span>⚡ {n(d.zaps)}</span>}</WithStats>
        </Suspense>
      }
      panel={
        <>
          <div className="fqm-vault-h">
            <b>The Vault</b>
            <Suspense fallback={null}>
              <WithStats stats={stats}>
                {(d) => {
                  // The design's "Shed · week 6 of 13": the live season and its week; the rank when
                  // there is no season on.
                  const line = d.season
                    ? `${d.season.name} · week ${d.season.week}${d.season.weeks ? ` of ${d.season.weeks}` : ''}`
                    : rankOf(d)
                  return line ? <span className="meta">{line}</span> : null
                }}
              </WithStats>
            </Suspense>
          </div>
          <Suspense fallback={null}>
            <WithStats stats={stats}>{(d) => <VaultStanding d={d} />}</WithStats>
          </Suspense>
          <Suspense fallback={null}>
            <WithStats stats={stats}>
              {(d) => (
                <Link href="/crew/store" className="fqm-vault-row">
                  <span className="fqm-grow">
                    <b>Streak freeze</b>
                    <small>
                      {(d.freezeTokens ?? 0) === 0
                        ? 'None saved. Spend Gems on one.'
                        : `You have ${d.freezeTokens} saved`}
                    </small>
                  </span>
                  <FqIcon name="chevron" />
                </Link>
              )}
            </WithStats>
          </Suspense>
          <Link href="/crew/store" className="btn pa lg">
            Open the Vault
          </Link>
        </>
      }
    />
  )

  // THE MEGA FOOTER (LIVE-1030, LIVE-1154): the design system's site footer at the end of the page, whose area
  // headings each open a mega panel upward, role-gated through the same registry columns as the rail
  // (lib/nav/footer-access.ts), its Legal column included, and the calls to action in each panel.
  const footerColumns = visibleFooterColumns(gateRole, props.staffRole ?? null, navAccess as Record<string, AccessLevel> | undefined)
    .map((c) => ({ title: c.title, links: c.links.map((l) => ({ label: l.label, href: l.href })) }))
  const footer = (
    <FqMegaFooter
      columns={footerColumns}
      tagline="Local groups that keep meeting. Find your Circle, host an Event, open a Space."
      ctas={
        props.anonymous
          ? [
              { label: 'Find your Circle', href: BETA_CTA_HREF, primary: true },
              { label: 'Open a Space', href: '/spaces' },
            ]
          : [
              { label: 'Start a Circle', href: '/circles/new', primary: true },
              { label: props.operatesSpaces ? 'Your Spaces' : 'Open a Space', href: props.operatesSpaces ? '/spaces/directory' : '/spaces/new' },
            ]
      }
    />
  )

  return (
    <MindlessProvider>
      <MovementProvider>
        <MembersKitRoot profileHref={profileHref}>
          <a className="fqm-skip" href="#main">
            Skip to content
          </a>
          <div className="fq-wash" aria-hidden />
          <FqAmbient />
          <FqHeader
            journeyV3={journeyV3}
            profile={profile}
            accountTools={props.accountTools}
            profileHref={profileHref}
            navAccess={navAccess}
            unreadCount={props.unreadCount}
            messagesUnread={props.messagesUnread}
            streak={stats.then((d) => d?.streak ?? 0)}
            launch={launchSystemEnabled() ? loadLaunchBox() : undefined}
            viewer={{ role: gateRole, staffRole: props.staffRole, operatesSpaces: props.operatesSpaces }}
            circles={circles.slice(0, 5).map((c) => ({ key: c.key, label: c.label, href: c.href, notices: c.notices, image: c.image }))}
            accountGroups={accountGroups}
            workGroups={workGroups}
            spaceDoor={spaceDoor}
            createGroup={createGroup}
            skins={skins}
            skin={props.skin}
            standing={
              <Suspense fallback={null}>
                <WithStats stats={stats}>{(d) => <DrawerHead d={d} />}</WithStats>
              </Suspense>
            }
          />
          {props.banner}
          <FqRailLayout
            left={{ full: leftFull, micro: leftMicro, tab: leftTab }}
            right={props.sidebar ? { full: props.sidebar, micro: props.sidebarMicro, tab: rightTab } : null}
            footer={footer}
            chromeOverrides={props.chromeOverrides}
            admin={{ role: gateRole, staffRole: props.staffRole, webRole: props.webRole, caps: props.caps, appOverrides: props.appOverrides }}
            journeyV3={journeyV3}
          >
            {props.children}
          </FqRailLayout>
          <FqToastHost />
        </MembersKitRoot>
      </MovementProvider>
    </MindlessProvider>
  )
}
