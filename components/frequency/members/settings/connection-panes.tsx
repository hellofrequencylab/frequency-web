import Link from 'next/link'
import { getMyConnectionPrefs, getConnectionSettings } from '@/lib/connections/connection-settings'
import { getMyProfileId } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'
import { getMatchingConsent } from '@/lib/resonance/matches'
import { getMyMatchPrefs } from '@/lib/match/prefs'
import { ConnectionPrefsForm } from '@/components/settings/connection-prefs-form'
import { LiveLocationToggle } from '@/components/settings/live-location-toggle'
import { FeedRadiusSlider } from '@/components/settings/feed-radius-slider'
import { ResonanceMatchingToggle } from '@/components/settings/resonance-matching-toggle'
import { MatchPrefsForm } from '@/components/settings/match-prefs-form'
import { chartResonanceMembersOn } from '@/lib/resonance/chart-flag'
import { BoardVisibilitySwitch } from '@/components/frequency/members/shared/board-visibility'
import { isOptedOut } from '@/app/(main)/crew/leaderboard/opt-out'
import { FeedWhySwitch } from './feed-why-switch'
import { hidesFeedWhy } from '@/lib/feed/why-pref'
import { FqAvatar } from '@/components/frequency/members/shared/avatar'
import { PaneSubhead } from './pane-head'

// The Settings panes that the DAWN suite keeps in ONE "Connections and location" section
// (the retired DAWN ConnectionsSection), split the way the reference names them
// (design_handoff/frequency/templates/members/Settings.html): Privacy, Location, Feed. The SAME
// controls and server actions, regrouped, plus the one privacy switch the reference names that the
// suite only offered on the board itself (Show me on leaderboards). Each pane is a Server Component the
// pane switcher keeps mounted behind its own Suspense.

// The viewer's own profile row and sign-in email, read the way the DAWN profile settings page reads
// them (app/(main)/settings/profile/page.tsx): the session client under RLS, by the signed-in auth
// user, and the email off that same session. Nothing here is anyone else's, so no bypass.
async function viewerRow() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('profiles')
    .select('id, display_name, handle, bio, avatar_url, phone, city, website, home_label, meta')
    .eq('auth_user_id', user.id)
    .maybeSingle()
  if (!data) return null
  return { ...(data as object), email: user.email ?? null } as unknown as {
    id: string
    display_name: string
    handle: string
    bio: string | null
    avatar_url: string | null
    phone: string | null
    city: string | null
    website: string | null
    home_label: string | null
    meta: Record<string, unknown> | null
    email: string | null
  }
}

/** Account: who you are signed in as, and ONE door to the profile editor (SCAN-1441). Name and About
 *  you used to be editable here AND on /settings/profile; the editor is now the only place. */
export async function AccountPaneForm() {
  const row = await viewerRow()
  if (!row) return null
  return (
    <div className="list">
      <div>
        <FqAvatar url={row.avatar_url} name={row.display_name} size="l" />
        <span className="grow">
          <span className="t1 mc-block">{row.display_name}</span>
          <span className="t2 [overflow-wrap:anywhere]">{row.email ? `${row.email}, the address you sign in with` : `@${row.handle}`}</span>
        </span>
        <Link className="btn sm" href="/settings/profile">
          Edit profile
        </Link>
      </div>
    </div>
  )
}

export async function PrivacyPane() {
  const [prefs, settings, myId, row] = await Promise.all([getMyConnectionPrefs(), getConnectionSettings(), getMyProfileId(), viewerRow()])
  if (!prefs) return null
  const [matching, matchPrefs] = await Promise.all([
    myId ? getMatchingConsent(myId) : Promise.resolve({ optedIn: false, optedOutAsTarget: false }),
    myId
      ? getMyMatchPrefs(myId)
      : Promise.resolve({ connectIntent: ['community'], romanceMode: false, astrologyOptIn: false, birthData: null }),
  ])
  return (
    <div className="stack mc-gap-20">
      <div className="list">
        <div>
          <span className="grow">
            <span className="t1 mc-block">Show me on leaderboards</span>
            <span className="t2">Your Circle&apos;s board and the season&apos;s. You still count toward the shared goal.</span>
          </span>
          <BoardVisibilitySwitch hidden={isOptedOut(row?.meta)} />
        </div>
      </div>
      <ConnectionPrefsForm
        initial={{
          directoryVisible: prefs.directoryVisible,
          discoverableBy: prefs.discoverableBy,
          locationBand: prefs.locationBand,
          discoveryRadiusM: prefs.discoveryRadiusM,
          ghostMode: prefs.ghostMode,
          hasHome: prefs.hasHome,
          minDiscoveryRadiusM: settings.minDiscoveryRadiusM,
          maxDiscoveryRadiusM: settings.maxDiscoveryRadiusM,
        }}
      />
      <PaneSubhead id="matching" title="Matching" intro="Off unless you turn it on. Nobody is introduced until you both say yes." />
      <ResonanceMatchingToggle initialOptedIn={matching.optedIn} initialMuted={matching.optedOutAsTarget} />
      <MatchPrefsForm
        initial={{
          romanceMode: matchPrefs.romanceMode,
          astrologyOptIn: matchPrefs.astrologyOptIn,
          birthDate: matchPrefs.birthData?.date ?? '',
          birthTime: matchPrefs.birthData?.time ?? '',
          birthPlace:
            matchPrefs.birthData?.place && typeof matchPrefs.birthData.place.lat === 'number' &&
            typeof matchPrefs.birthData.place.lng === 'number'
              ? { label: matchPrefs.birthData.place.label, lat: matchPrefs.birthData.place.lat, lng: matchPrefs.birthData.place.lng }
              : null,
        }}
      />
      {chartResonanceMembersOn() ? (
        <p className="t2" data-settings-your-chart-link>
          <Link href="/profile/chart">Your chart</Link>: your reading, Birth Chart Resonance and the profile chip.
        </p>
      ) : null}
    </div>
  )
}

export async function LocationPane() {
  const [prefs, row] = await Promise.all([getMyConnectionPrefs(), viewerRow()])
  if (!prefs) return null
  return (
    <div className="stack mc-gap-20">
      {/* A caption over a read-only value and a link, not a label: there is no control for it to name
          (check:labels, ADR-966). The kit's `.mu-label` is the same 13px muted line `.field label` draws. */}
      <div className="field">
        <p className="mu-label">Home base</p>
        <div className="row wrap">
          <span className="t1 grow">{row?.home_label || row?.city || 'Not set yet'}</span>
          <Link className="btn sm" href="/settings/profile">
            {prefs.hasHome ? 'Change' : 'Set your home base'}
          </Link>
        </div>
        <span className="t2">Powers what is near you. Only a fuzzed area is ever shown, never your address.</span>
      </div>
      <LiveLocationToggle initialLive={prefs.liveMode} liveUpdatedAt={prefs.liveUpdatedAt} />
    </div>
  )
}

export async function FeedPane() {
  const [prefs, row] = await Promise.all([getMyConnectionPrefs(), viewerRow()])
  if (!prefs) return null
  return (
    <div className="stack mc-gap-20">
      <FeedRadiusSlider initialRadiusM={prefs.feedRadiusM} />
      <div className="list">
        <div>
          <span className="grow">
            <span className="t1 mc-block">Show why I see things</span>
            <span className="t2">A short reason on picks and posts, like From your Circle or Near you.</span>
          </span>
          <FeedWhySwitch shown={!hidesFeedWhy(row?.meta)} />
        </div>
      </div>
    </div>
  )
}
