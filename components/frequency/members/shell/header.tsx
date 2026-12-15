'use client'

import { DraftsCount } from './drafts-count'

// THE FREQUENCY MEMBER HEADER, on the members kit's official app shell (templates/members/app/shell.js;
// kit-members.css `.ap-hdr`, `.ap-nav`, `.ap-mega`, `.ap-sheets`, `.ap-scrim`).
//
//   <header .ap-hdr [.scrolled] [.open]>
//     .ap-hdr-l   the flowing wordmark (.ap-logo) and the roundel the kit swaps in under 1240px
//     .ap-hdr-c   the section pill (.ap-nav), Search (⌘K), Messages, Notifications, the Zap button
//     .ap-hdr-r   the avatar, a menu button opening the account sheet (personal and account rows,
//                 the look, Sign out; nav.ts FQ_ACCOUNT_MENU and the platform `profile` menu)
//   .ap-mega      the full-width section menu        .ap-sheets  the Zap, Notifications and account sheets
//   .ap-scrim     the click-away layer under them
//
// The kit owns the look: transparent at the top, frosted once scrolled (`.scrolled`, past 8px) or with
// a menu open (`.open`). Escape, the scrim or a navigation closes whatever is open.
//
// Owner rulings over the design (2026-10-13): the pill's FIRST item is a plain link, "Home" on the Feed
// (to MEMBER_HOME_HREF) and "Feed" everywhere else (homeFeedItem), not a menu section; the logo goes to
// the Feed, and on the Feed it scrolls to the top and refreshes the stream; every menu section ends
// with the Frequency website row (FQ_SITE_LINKS); the menu panel paints no background
// (members-shell.css).
//
// PHONES (under 768px, members-shell.css): the section pill and the header's Zap give way to the
// bottom tab bar (tab-bar.tsx, DAWN's Menu · Feed · Zap · Events · Marketplace). Its Menu opens the left
// rail as a drawer (shell.js: `rl-drawer` on the kit root slides `.ap-rail-l` in) and its Zap rises the
// Zap sheet from the bottom. This header draws both: the drawer is the profile card with the member's
// standing, the core-feature tiles, the Feed / Home link, the shortcuts, Your Circles, every section's
// rows and the Frequency website row. It is a modal dialog: focus moves in and is trapped, Escape,
// the scrim, a link or growing past 768px closes it, focus returns to the Menu tab, and the page
// behind does not scroll. Reduced motion drops the slide (members-shell.css).
//
// Every count here is the one the layout already reads (notifications unread, messages unread,
// the viewer's streak); nothing is sample data.

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { Suspense, use, useEffect, useRef, useState, useTransition } from 'react'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import { MemberSearch } from './member-search'
import { BellButton, BellSheet } from './bell'
import { calmSpine, type NavViewer } from '@/lib/nav/registry'
import { getInitials } from '@/lib/utils'
import { isFullTakeover, isFullViewportEditor, isFullWidthEditor, journeyViewOf } from '@/lib/layout/page-chrome'
import { FEED_HREF, FQ_ABOUT_LINKS, FQ_NAV, MESSAGES_HREF, SEARCH_HREF, FQ_SHORTCUTS, FQ_SITE_LINKS, areaFor, canShow, homeFeedItem, photoUrl, resolveHref, type FqMenuGroup, type FqNavSection } from './nav'
import { avatarBg } from './avatar'
import { CircleMark } from './circle-mark'
import { setThemeSkin } from '@/app/(main)/settings/appearance/actions'
import { canChooseMode } from '@/lib/theme/mode'
import { hasAccount, readStoredMode, syncMode, writeStoredMode, type ThemeMode } from '@/lib/theme/apply-mode'
import { clearAllDrafts } from '@/components/studio/spark/draft/draft-store'
import { NavProgress } from '@/components/frequency/shared/nav-progress'
import { FqTabBar, tabActive } from './tab-bar'
import { LaunchPill, LaunchSheet } from './launch-box'
import type { LaunchBoxView } from '@/lib/launch/box-state'
import { AccountTools, type AccountToolsProps } from './account-tools'

/** Hand a Zap tap to the one Capture pop-up (components/feed/capture-launcher.tsx listens). */
function openCapture(mode?: 'post' | 'contact') {
  window.dispatchEvent(new CustomEvent('open-capture', { detail: { mode } }))
}

type Open = FqNavSection['key'] | 'zap' | 'bell' | 'me' | 'launch' | 'drawer' | null

/** A Circle in the phone drawer (My Frequency, the same rows the left rail shows). */
interface FqDrawerCircle {
  key: string
  label: string
  href: string
  notices: number
  /** The Circle's picture, drawn as its mark like the left rail's (LIVE-1043). */
  image?: string | null
}

interface FqHeaderProps {
  accountTools?: AccountToolsProps
  profile: { display_name: string; handle: string; avatar_url: string | null }
  profileHref: string
  navAccess?: Record<string, string>
  unreadCount: number
  messagesUnread: number
  /** The viewer's streak, resolved behind Suspense (The Quest menu's footer line). */
  streak: Promise<number>
  viewer: NavViewer
  /** The viewer's Circles, for the phone drawer. */
  circles: FqDrawerCircle[]
  /** The avatar menu (personal and account), resolved and gated on the server (nav.ts). */
  accountGroups: FqMenuGroup[]
  /** The work menu (Lead and admin), the rail foot's; the phone drawer repeats it. */
  workGroups: FqMenuGroup[]
  /** Your Space (owners only) and the Create group, lifted to the top (nav.ts liftTopGroups). */
  spaceDoor?: { label: string; href: string }
  createGroup?: FqMenuGroup
  /** The selectable skins and the member's current one, for the avatar menu's look control. */
  skins: { id: string; label: string }[]
  skin: string
  /** The member's standing (streak, Zaps, Gems), server-rendered behind Suspense, for the phone
   *  drawer's head: on a phone the rails that carry it are away. */
  standing?: React.ReactNode
  /** The Vera launch box for a member with a launch running, resolved behind Suspense; null otherwise. */
  launch?: Promise<LaunchBoxView | null>
  /** This viewer gets the rebuilt Journey views (lib/journeys/v3.ts): Focus keeps the header, and on
   *  Journey views Zap goes quiet (an outline) so the view's one action is the only filled thing. */
  journeyV3?: boolean
}

export function FqHeader({
  profile,
  profileHref,
  navAccess,
  unreadCount,
  messagesUnread,
  streak,
  viewer,
  circles,
  accountGroups,
  workGroups,
  spaceDoor,
  createGroup,
  skins,
  skin,
  standing,
  accountTools,
  launch,
  journeyV3 = false,
}: FqHeaderProps) {
  const pathname = usePathname() ?? ''
  const router = useRouter()
  const area = areaFor(pathname, profileHref)
  const first = homeFeedItem(pathname)
  const [open, setOpen] = useState<Open>(null)
  // The last section opened stays in the menu while it fades out.
  const [shown, setShown] = useState<FqNavSection | null>(null)
  const [scrolled, setScrolled] = useState(false)
  const [moving, setMoving] = useState(false)
  const [lastPath, setLastPath] = useState(pathname)
  const hdrRef = useRef<HTMLElement>(null)
  const menuRef = useRef<HTMLButtonElement>(null)
  const drawerRef = useRef<HTMLElement>(null)
  const meBtnRef = useRef<HTMLButtonElement>(null)
  const meSheetRef = useRef<HTMLDivElement>(null)
  const drawerOn = open === 'drawer'
  const meOn = open === 'me'

  // A navigation closes any open menu or sheet.
  if (lastPath !== pathname) {
    setLastPath(pathname)
    if (open) setOpen(null)
  }

  // shell.js `hdrState`: frosted once the page has scrolled past 8px, and `idle` once scrolling has
  // rested for 900ms (README §1, Scroll behaviour: the wash and the shadow settle back).
  // The document is the page's scroller, but a route may scroll its body in the main column instead, and
  // then window.scrollY stays 0 while content slides under the header. A capture-phase listener hears
  // every scroll; the header frosts when the document or the main column has moved (rail scrollers sit
  // beside the header, never under it, so they do not count).
  useEffect(() => {
    const main = () => document.getElementById('main')
    let rest: ReturnType<typeof setTimeout> | undefined
    const onScroll = () => {
      setScrolled(window.scrollY > 8 || (main()?.scrollTop ?? 0) > 8)
      setMoving(true)
      clearTimeout(rest)
      rest = setTimeout(() => setMoving(false), 900)
    }
    onScroll()
    document.addEventListener('scroll', onScroll, { passive: true, capture: true })
    return () => {
      clearTimeout(rest)
      document.removeEventListener('scroll', onScroll, { capture: true })
    }
  }, [])

  // Header sheets keep their own Escape handler; MemberSearch owns search requests and dismissal.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(null) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // The phone drawer (shell.js `rl-drawer`): the kit slides `.ap-rail-l` in when the kit root carries
  // the class. While open: focus moves in and is trapped, the page behind is locked, and growing past
  // the tab bar's 768px breakpoint (where the drawer does not exist) closes it. On close, focus that was
  // in the drawer returns to the tab bar's Menu button.
  useEffect(() => {
    const root = hdrRef.current?.closest<HTMLElement>('[data-kit]')
    const drawer = drawerRef.current
    const menuBtn = menuRef.current
    if (!root || !drawer || !drawerOn) return
    root.classList.add('rl-drawer')
    const html = document.documentElement
    const prevOverflow = html.style.overflow
    html.style.overflow = 'hidden'
    const focusables = () =>
      Array.from(drawer.querySelectorAll<HTMLElement>('a[href],button:not([disabled])')).filter((el) => el.offsetParent !== null)
    focusables()[0]?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return
      const list = focusables()
      if (list.length === 0) return
      const first = list[0]!
      const last = list[list.length - 1]!
      if (e.shiftKey && (document.activeElement === first || !drawer.contains(document.activeElement))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (document.activeElement === last || !drawer.contains(document.activeElement))) {
        e.preventDefault()
        first.focus()
      }
    }
    const wide = window.matchMedia('(min-width: 768px)')
    const onWide = () => {
      if (wide.matches) setOpen(null)
    }
    document.addEventListener('keydown', onKey)
    wide.addEventListener('change', onWide)
    return () => {
      root.classList.remove('rl-drawer')
      html.style.overflow = prevOverflow
      document.removeEventListener('keydown', onKey)
      wide.removeEventListener('change', onWide)
      if (drawer.contains(document.activeElement)) menuBtn?.focus()
    }
  }, [drawerOn])

  // The avatar menu: focus moves to its first row on open and, if it is still inside when the menu
  // closes (Escape, the scrim, a row), back to the avatar.
  useEffect(() => {
    const sheet = meSheetRef.current
    const btn = meBtnRef.current
    if (!meOn || !sheet) return
    sheet.querySelector<HTMLElement>('a[href],button:not([disabled])')?.focus()
    return () => {
      if (sheet.contains(document.activeElement)) btn?.focus()
    }
  }, [meOn])

  if (isFullViewportEditor(pathname, { journeyV3 })) return null
  // The rebuilt Journey views (2026-12-15 design): Zap is an outline there, and while a step is open
  // (Focus) the header drops Zap and the section pill's fill. On a phone the StepBar is Focus's one
  // bottom bar, so the tab bar steps aside there too.
  const journeyView = journeyV3 ? journeyViewOf(pathname) : null
  // The tab bar steps aside where the page owns the bottom edge: a full-width builder, a takeover (the
  // Mindless door and timer, the scanner) and a message thread, whose composer sits at its foot.
  const showTabBar =
    !isFullWidthEditor(pathname) && !isFullTakeover(pathname) && !/^\/messages\/.+/.test(pathname) && journeyView !== 'focus'

  const toggle = (k: Exclude<Open, null>) => {
    // Zap is not a header sheet any more: it opens the one Capture pop-up (CaptureLauncher, mounted in
    // app/(main)/layout.tsx), so every Zap door lands on the same surface.
    if (k === 'zap') {
      setOpen(null)
      openCapture()
      return
    }
    const next = open === k ? null : k
    const s = FQ_NAV.find((x) => x.key === next)
    if (s) setShown(s)
    setOpen(next)
  }
  const megaOn = FQ_NAV.some((s) => s.key === open)

  // A Link to the page you are on does nothing, so on the Feed the logo goes back to the top of the
  // stream and refreshes it instead.
  const onLogo = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (pathname !== FEED_HREF || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return
    e.preventDefault()
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' })
    router.refresh()
  }

  const hdrClass = ['ap-hdr', scrolled && 'scrolled', scrolled && !moving && !open && 'idle', open && 'open'].filter(Boolean).join(' ')

  return (
    <>
      <NavProgress />
      <header className={hdrClass} ref={hdrRef} data-journey={journeyView ?? undefined}>
        <div className="ap-hdr-l">
          <Link href={FEED_HREF} className="ap-logo fq-logo-flow" aria-label="Frequency, your Feed" onClick={onLogo} />
          <Link href={FEED_HREF} className="ap-roundel" aria-label="Frequency, your Feed" onClick={onLogo} />
        </div>
        <div className="ap-hdr-c">
          <nav className="ap-nav" aria-label="Sections">
            <Link href={first.href} title={first.label}>
              <FqIcon name={first.icon} />
              <span>{first.label}</span>
            </Link>
            {FQ_NAV.map((s) => {
              const on = open === s.key || (open == null && area === s.key)
              return (
                <button
                  key={s.key}
                  type="button"
                  className={on ? 'on' : undefined}
                  aria-expanded={open === s.key}
                  aria-controls="fqm-menu"
                  aria-current={area === s.key ? 'page' : undefined}
                  onClick={() => toggle(s.key)}
                >
                  <FqIcon name={s.icon} />
                  <span>{s.label}</span>
                </button>
              )
            })}
          </nav>
          <span className="ap-sp" />
          <Link href={SEARCH_HREF} className="ap-search" title="Search ⌘K">
            <FqIcon name="search" />
            <span>Search</span>
            <kbd>⌘K</kbd>
          </Link>
          <Link
            href={MESSAGES_HREF}
            className="ap-ic"
            title="Messages"
            aria-label={messagesUnread > 0 ? `Messages, ${messagesUnread} unread` : 'Messages'}
          >
            <FqIcon name="message" />
            {messagesUnread > 0 && <i />}
          </Link>
          <BellButton unreadCount={unreadCount} open={open === 'bell'} onToggle={() => toggle('bell')} />
          {journeyView !== 'focus' && (
            <button type="button" className={journeyView ? 'btn ap-zap jy-zap-quiet' : 'btn pa ap-zap'} aria-haspopup="dialog" onClick={() => toggle('zap')} aria-label="Zap">
              <FqIcon name="zap" />
              <span className="ap-zap-l">Zap</span>
            </button>
          )}
        </div>
        <div className="ap-hdr-r">
          {launch && (
            <Suspense fallback={null}>
              <LaunchSlot launch={launch} render={(v) => <LaunchPill view={v} open={open === 'launch'} onToggle={() => toggle('launch')} />} />
            </Suspense>
          )}
          <button
            type="button"
            ref={meBtnRef}
            className="ap-me"
            title={profile.display_name}
            aria-label={`Your account, ${profile.display_name}`}
            aria-haspopup="dialog"
            aria-expanded={meOn}
            aria-controls="fqm-me"
            data-photo={profile.avatar_url ? '' : undefined}
            onClick={() => toggle('me')}
          >
            <span className="fqm-header-avatar" style={avatarBg(profile.avatar_url)} aria-hidden />
            <span className="fqm-header-initials" aria-hidden>{getInitials(profile.display_name)}</span>
          </button>
        </div>
      </header>

      <div
        className={megaOn ? 'ap-mega on' : 'ap-mega'}
        id="fqm-menu"
        role="region"
        aria-label={shown?.label ?? 'Menu'}
        aria-hidden={!megaOn}
        inert={!megaOn}
        onClick={(e) => {
          // A row to the page you are on (Events from /events, a #hash) changes no route, so the
          // pathname reset above never fires: the click closes the menu itself (SCAN-912).
          if ((e.target as HTMLElement).closest('a')) setOpen(null)
        }}
      >
        {shown && <MegaMenu section={shown} navAccess={navAccess} profileHref={profileHref} streak={streak} />}
      </div>
      <div className="ap-sheets">
        <div
          className={open === 'bell' ? 'ap-sheet on' : 'ap-sheet'}
          data-s="bell"
          role="dialog"
          aria-label="Notifications"
          aria-hidden={open !== 'bell'}
          inert={open !== 'bell'}
        >
          {open === 'bell' && <BellSheet />}
        </div>
        {launch && (
          <div
            className={open === 'launch' ? 'ap-sheet fqm-launch on' : 'ap-sheet fqm-launch'}
            id="fqm-launch"
            role="dialog"
            aria-label="Your launch"
            aria-hidden={open !== 'launch'}
            inert={open !== 'launch'}
          >
            {open === 'launch' && (
              <Suspense fallback={null}>
                <LaunchSlot launch={launch} render={(v) => <LaunchSheet view={v} onClose={() => setOpen(null)} />} />
              </Suspense>
            )}
          </div>
        )}
        <div
          ref={meSheetRef}
          className={meOn ? 'ap-sheet fqm-acct on' : 'ap-sheet fqm-acct'}
          id="fqm-me"
          role="dialog"
          aria-label="Your account"
          aria-hidden={!meOn}
          inert={!meOn}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('a')) setOpen(null)
          }}
        >
          {meOn && (
            <AccountSheet
              profile={profile}
              profileHref={profileHref}
              groups={accountGroups}
              accountTools={accountTools}
              skins={skins}
              skin={skin}
              onClose={() => setOpen(null)}
            />
          )}
        </div>
      </div>
      <div className={open ? 'ap-scrim on' : 'ap-scrim'} aria-hidden onClick={() => setOpen(null)} />
      <aside
        ref={drawerRef}
        id="fqm-drawer"
        className="ap-rail ap-rail-l fqm-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        aria-hidden={!drawerOn}
        inert={!drawerOn}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest('a, .fqm-vera-card')) setOpen(null)
        }}
      >
        <Drawer
          profile={profile}
          profileHref={profileHref}
          pathname={pathname}
          navAccess={navAccess}
          messagesUnread={messagesUnread}
          circles={circles}
          workGroups={workGroups}
          spaceDoor={spaceDoor}
          createGroup={createGroup}
          accountGroups={accountGroups}
          standing={standing}
          onCapture={() => { setOpen(null); openCapture() }}
          onAction={(a) => {
            setOpen(null)
            menuAction(a)
          }}
        />
      </aside>

      {showTabBar && (
        <FqTabBar
          ref={menuRef}
          pathname={pathname}
          viewer={viewer}
          menuOpen={drawerOn}
          onMenu={() => toggle('drawer')}
          onZap={() => toggle('zap')}
          menuCount={circles.reduce((sum, c) => sum + (c.notices > 0 ? 1 : 0), 0)}
        />
      )}

      <MemberSearch viewer={viewer} />
    </>
  )
}

/** The phone drawer's body: shell.js's left rail (`.rl-scroll`, `.rl-g`, `.rl-h`, `.rl-row`, `.rl-n`)
 *  filled with this shell's own rail: who you are, the Feed / Home link, Capture a moment, the
 *  shortcuts with their live counts, Your Circles, then each section's rows (less the shortcuts it
 *  already listed) and the Frequency website row (owner ruling). */
function Drawer({
  profile,
  profileHref,
  pathname,
  navAccess,
  messagesUnread,
  circles,
  workGroups,
  spaceDoor,
  createGroup,
  accountGroups,
  standing,
  onCapture,
  onAction,
}: {
  profile: FqHeaderProps['profile']
  profileHref: string
  pathname: string
  navAccess?: Record<string, string>
  messagesUnread: number
  circles: FqDrawerCircle[]
  workGroups: FqMenuGroup[]
  spaceDoor?: { label: string; href: string }
  createGroup?: FqMenuGroup
  accountGroups: FqMenuGroup[]
  standing?: React.ReactNode
  onCapture: () => void
  onAction: (a: MenuAction) => void
}) {
  const first = homeFeedItem(pathname)
  const shortcuts = FQ_SHORTCUTS.filter((s) => canShow(s, navAccess))
  const tiles = DRAWER_TILES.filter((t) => canShow(t, navAccess))
  const listed = new Set([
    first.href,
    profileHref,
    ...tiles.map((t) => t.href),
    ...shortcuts.map((s) => s.href),
    ...circles.map((c) => c.href),
    ...(spaceDoor ? [spaceDoor.href] : []),
    ...(createGroup?.rows.flatMap((r) => (r.href ? [r.href] : [])) ?? []),
  ])
  const row = (href: string, label: string, icon: FqIconName, count = 0) => {
    const on = href === pathname
    return (
      <Link key={href + label} href={href} className={on ? 'rl-row on' : 'rl-row'} aria-current={on ? 'page' : undefined}>
        <FqIcon name={icon} />
        <span>{label}</span>
        {href === '/drafts' ? <DraftsCount href={href} count={count} /> : count > 0 && (
          <b className="rl-n" aria-label={`${count} new`}>
            {count}
          </b>
        )}
      </Link>
    )
  }
  return (
    <nav className="rl-scroll" aria-label="Menu">
      <Link href={profileHref} className="fqm-me-row fqm-drawer-me">
        <span className="fqm-av" style={{ width: 44, height: 44, ...avatarBg(profile.avatar_url) }} aria-hidden>
          {profile.avatar_url ? null : getInitials(profile.display_name)}
        </span>
        <span className="fqm-grow">
          <b>{profile.display_name}</b>
          <small>@{profile.handle}</small>
        </span>
      </Link>
      {standing}
      <button type="button" className="fqm-vera-card" data-energy="still" onClick={() => window.dispatchEvent(new Event('open-vera'))}>
        <span className="fqm-vera-orb fq-breathe" aria-hidden />
        <span>
          <b>Ask Vera</b>
          <small>Help, events, practices</small>
        </span>
        <FqIcon name="chevron" />
      </button>
      <div className="fqm-tiles">
        {tiles.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            className="fqm-tile"
            data-tone={t.tone}
            aria-current={tabActive(pathname, t.href) ? 'page' : undefined}
          >
            <i>
              <FqIcon name={t.icon} />
            </i>
            <span>{t.label}</span>
            {t.badge === 'messages' && messagesUnread > 0 && <b aria-label={`${messagesUnread} unread`}>{messagesUnread}</b>}
          </Link>
        ))}
      </div>
      {/* Your Space and Create, at the top (owner, 2026-11-17), the same rows the desktop rail lifts. */}
      {(spaceDoor || createGroup) && (
        <div className="rl-g">
          {spaceDoor && row(spaceDoor.href, spaceDoor.label, 'space')}
          {createGroup && <span className="rl-h">Create</span>}
          {createGroup?.rows.map((r) => (r.href ? row(r.href, r.label, r.icon) : null))}
        </div>
      )}
      <div className="rl-g">
        {first.label === 'Home' && row(first.href, first.label, first.icon)}
        <button type="button" className="rl-row" onClick={onCapture}>
          <FqIcon name="zap" />
          <span>Capture a moment</span>
        </button>
        <button type="button" className="rl-row" onClick={() => onAction('invite')}>
          <FqIcon name="invite" />
          <span>Invite a friend</span>
        </button>
        {shortcuts
          .filter((s) => !tiles.some((t) => t.href === s.href) && !TAB_BAR_HREFS.has(s.href))
          .map((s) => row(s.href, s.label, s.icon, s.badge === 'messages' ? messagesUnread : 0))}
      </div>
      {circles.length > 0 && (
        <div className="rl-g">
          <span className="rl-h">Your Circles</span>
          {circles.map((c) => {
            const on = c.href === pathname
            return (
              <Link key={c.key} href={c.href} className={on ? 'rl-row on' : 'rl-row'} aria-current={on ? 'page' : undefined}>
                <span className="fqm-circle-orb fqm-drawer-orb" aria-hidden>
                  <CircleMark label={c.label} image={c.image} />
                </span>
                <span>{c.label}</span>
                {c.notices > 0 && (
                  <b className="rl-n" aria-label={`${c.notices} new`}>
                    {c.notices}
                  </b>
                )}
              </Link>
            )
          })}
        </div>
      )}
      {FQ_NAV.map((sec) => {
        const items = sec.cols
          .flatMap((c) => c.items)
          .filter((it) => canShow(it, navAccess) && !listed.has(resolveHref(it.href, profileHref)))
        items.forEach((it) => listed.add(resolveHref(it.href, profileHref)))
        if (items.length === 0) return null
        return (
          <div key={sec.key} className="rl-g">
            <span className="rl-h">{sec.label}</span>
            {items.map((it) => row(resolveHref(it.href, profileHref), it.label, it.icon))}
          </div>
        )
      })}
      {[...workGroups, ...accountGroups].map((g) => {
        // The rail foot's work menu and the avatar menu, less what the drawer already listed.
        const rows = g.rows.filter((r) => !r.href || !listed.has(r.href))
        rows.forEach((r) => {
          if (r.href) listed.add(r.href)
        })
        if (rows.length === 0) return null
        return (
          <div key={g.label} className="rl-g">
            <span className="rl-h">{g.label}</span>
            {rows.map((r) =>
              r.href ? (
                row(r.href, r.label, r.icon, r.count)
              ) : (
                <button key={r.key} type="button" className="rl-row" onClick={() => r.action && onAction(r.action)}>
                  <FqIcon name={r.icon} />
                  <span>{r.label}</span>
                </button>
              ),
            )}
          </div>
        )
      })}
      <div className="rl-g">
        <span className="rl-h">Frequency</span>
        {/* One link per destination: About and Guidelines sit in both lists, and the duplicate keys made
            React warn and drop rows (visual sweep 2026-11-03, after #4546). */}
        {[...FQ_SITE_LINKS, ...FQ_ABOUT_LINKS].filter((l, i, all) => all.findIndex((o) => o.href === l.href) === i).map((l) => (
          <Link key={l.href} href={l.href} className="rl-sub">
            {l.label}
          </Link>
        ))}
      </div>
      <div className="rl-g">
        <SignOut className="rl-row" />
      </div>
    </nav>
  )
}

/** The core features, one tap from Menu: the drawer's tile grid, each in its own tone so the grid
 *  reads at a glance. Gated like every other row (NAV_AREAS key). The Feed, Events and Marketplace are
 *  the tab bar's own, so they are not repeated here. */
/** The tab bar's own destinations, which the drawer does not repeat. */
const TAB_BAR_HREFS = new Set(calmSpine().map((t) => t.node.href))

const DRAWER_TILES: readonly {
  label: string
  href: string
  icon: FqIconName
  tone: 'ink' | 'aqua' | 'sun' | 'magenta'
  navKey?: string
  badge?: 'messages'
}[] = [
  { label: 'Circles', href: '/circles', icon: 'circle', tone: 'ink', navKey: 'circles' },
  { label: 'Messages', href: '/messages', icon: 'message', tone: 'aqua', navKey: 'messageBoards', badge: 'messages' },
  { label: 'My Quest', href: '/crew', icon: 'standing', tone: 'sun', navKey: 'quest' },
  // Spaces took Mindless's tile (owner, 2026-10-16: "Replace mindless with spaces in the ios menu"). It
  // lands where the desktop Business Spaces shortcut does; Mindless stays one tap away in the Zap sheet
  // and The Quest.
  { label: 'Spaces', href: '/spaces/directory', icon: 'space', tone: 'magenta' },
  { label: 'Journeys', href: '/journeys', icon: 'program', tone: 'aqua', navKey: 'journeys' },
  { label: 'Practices', href: '/practices', icon: 'checkin', tone: 'sun', navKey: 'practices' },
  { label: 'Members', href: '/network', icon: 'contacts', tone: 'ink', navKey: 'people' },
  { label: 'Around You', href: '/nearby', icon: 'pin', tone: 'magenta', navKey: 'nearby' },
]

type MenuAction = NonNullable<FqMenuGroup['rows'][number]['action']>

/** The two sheet-opening rows: the global invite and support sheets (layout.tsx mounts both
 *  launchers; DAWN's account dropdown dispatches the same events). */
function menuAction(a: MenuAction) {
  if (a === 'invite') window.dispatchEvent(new Event('open-invite'))
  else window.dispatchEvent(new CustomEvent('open-support', { detail: { type: 'bug' } }))
}

/** Sign out: the POST to /auth/signout, clearing this device's Spark drafts first (the rule
 *  components/layout/sign-out-form.tsx documents, without its lucide icon). */
function SignOut({ className }: { className: string }) {
  const clear = () => {
    try {
      clearAllDrafts(window.localStorage)
    } catch {
      // A blocked jar has no drafts to leave behind.
    }
  }
  return (
    <form action="/auth/signout" method="POST" onSubmit={clear}>
      <button type="submit" className={className}>
        <FqIcon name="door" />
        <span>Sign out</span>
      </button>
    </form>
  )
}

const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
  { id: 'system', label: 'System' },
]

/** The avatar menu: who you are, the personal and account rows (grouped as DAWN's account menu
 *  groups them), the look (the skin, and light or dark) and Sign out. */
function AccountSheet({
  accountTools,
  profile,
  profileHref,
  groups,
  skins,
  skin,
  onClose,
}: {
  accountTools?: AccountToolsProps
  profile: FqHeaderProps['profile']
  profileHref: string
  groups: FqMenuGroup[]
  skins: FqHeaderProps['skins']
  skin: string
  onClose: () => void
}) {
  // Mounted only while open (after a click, never on the server), so the browser-only stored mode
  // is read straight into state.
  const [mode, setMode] = useState<ThemeMode>(() => readStoredMode())
  const [canMode] = useState(() => canChooseMode(hasAccount()))
  const [pickedSkin, setPickedSkin] = useState(skin)
  const [, start] = useTransition()
  const pickMode = (m: ThemeMode) => {
    setMode(m)
    writeStoredMode(m)
    syncMode()
  }
  const pickSkin = (id: string) => {
    setPickedSkin(id)
    start(() => setThemeSkin(id))
  }
  return (
    <>
      <Link href={profileHref} className="fqm-acct-head">
        <span className="fqm-av" style={{ width: 40, height: 40, ...avatarBg(profile.avatar_url) }} aria-hidden>
          {profile.avatar_url ? null : getInitials(profile.display_name)}
        </span>
        <span>
          <b>{profile.display_name}</b>
          <small>@{profile.handle} · View profile</small>
        </span>
      </Link>
      {groups.map((g) => {
        const rows = g.rows.filter((r) => r.href !== profileHref)
        if (rows.length === 0) return null
        return (
          <div key={g.label} className="fqm-acct-g">
            {groups.length > 1 && <span className="k">{g.label}</span>}
            {rows.map((r) =>
              r.href ? (
                <Link key={r.key} href={r.href} className="fqm-acct-row">
                  <FqIcon name={r.icon} />
                  <span>{r.label}</span>
                  <DraftsCount href={r.href} count={r.count} />
                </Link>
              ) : (
                <button
                  key={r.key}
                  type="button"
                  className="fqm-acct-row"
                  onClick={() => {
                    onClose()
                    if (r.action) menuAction(r.action)
                  }}
                >
                  <FqIcon name={r.icon} />
                  <span>{r.label}</span>
                </button>
              ),
            )}
          </div>
        )
      })}
      <div className="fqm-acct-g">
        <span className="k">Look</span>
        {skins.length > 1 && (
          <div className="fqm-seg" role="group" aria-label="Theme">
            {skins.map((s) => (
              <button key={s.id} type="button" aria-pressed={pickedSkin === s.id} onClick={() => pickSkin(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
        )}
        {canMode && (
          <div className="fqm-seg" role="group" aria-label="Light or dark">
            {MODES.map((m) => (
              <button key={m.id} type="button" aria-pressed={mode === m.id} onClick={() => pickMode(m.id)}>
                {m.label}
              </button>
            ))}
          </div>
        )}
      </div>
      {accountTools && <AccountTools {...accountTools} />}
      <SignOut className="fqm-acct-row fqm-acct-out" />
      <nav className="fqm-acct-about" aria-label="About Frequency">
        {FQ_ABOUT_LINKS.map((l) => (
          <Link key={l.href} href={l.href}>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  )
}

/** shell.js `megaHTML`: two link columns, the photo cards, the footer line and its call to action,
 *  then the Frequency website row (owner ruling). */
function MegaMenu({
  section,
  navAccess,
  profileHref,
  streak,
}: {
  section: FqNavSection
  navAccess?: Record<string, string>
  profileHref: string
  streak: Promise<number>
}) {
  return (
    <>
      <div className="ap-mega-in">
        {section.cols.map((c) => (
          <div key={c.h} className="ap-mega-col">
            <span className="k">{c.h}</span>
            {c.items
              .filter((it) => canShow(it, navAccess))
              .map((it) => (
                <Link key={it.label} href={resolveHref(it.href, profileHref)}>
                  <FqIcon name={it.icon} />
                  <span>
                    <b>{it.label}</b>
                    <span>{it.sub}</span>
                  </span>
                </Link>
              ))}
          </div>
        ))}
        <div className="ap-mega-cards">
          {section.cards.map((k) => (
            <Link key={k.title} href={resolveHref(k.href, profileHref)}>
              <span className="ph" style={{ backgroundImage: `url(${photoUrl(k.photo)})` }} />
              <span className="k">{k.kicker}</span>
              <span className="h3">{k.title}</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="ap-mega-foot">
        {section.key === 'quest' ? (
          <Suspense fallback={<span>{section.foot}</span>}>
            <StreakFoot streak={streak} line={section.foot} />
          </Suspense>
        ) : (
          <span>{section.foot}</span>
        )}
        <Link href={resolveHref(section.footHref, profileHref)} className="btn pa lg">
          {section.footCta}
        </Link>
      </div>
      <nav className="fqm-mega-site" aria-label="Frequency website">
        <span className="k">Frequency</span>
        {FQ_SITE_LINKS.map((l) => (
          <Link key={l.href} href={l.href}>
            {l.label}
          </Link>
        ))}
      </nav>
    </>
  )
}

/** Resolves the launch box promise and draws what the caller gives it; nothing while there is no launch. */
function LaunchSlot({ launch, render }: { launch: Promise<LaunchBoxView | null>; render: (v: LaunchBoxView) => React.ReactNode }) {
  const v = use(launch)
  return v ? <>{render(v)}</> : null
}

/** "Day 12. You showed up again." with the viewer's real streak; the bare line when there is none. */
function StreakFoot({ streak, line }: { streak: Promise<number>; line: string }) {
  const n = use(streak)
  return <span>{n > 0 ? `Day ${n}. ${line}` : line}</span>
}
