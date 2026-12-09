// THE "YOU" LAYER OF THE RIGHT RAIL (owner 2026-12-09, feed rethink: "Consider the right rail as well. We can clarify
// a lot of settings and features by organizing them there to take pressure off the feed"). The Feed's centre column
// carries plans and people; the rail carries where you are, your setup and how the Feed is tuned. Each panel is a
// Server Component, reads the request-cached viewer row, and renders nothing when it has nothing real to say.

import type { CSSProperties } from 'react'
import Link from 'next/link'
import { getCachedViewerProfile } from '@/lib/auth'
import { getStartedView } from '@/lib/launch/get-started'
import { loadPostPublishList } from '@/lib/launch/get-started-io'
import { LaunchGetStartedBox } from '@/components/launch/launch-get-started'
import { FqIcon } from '@/components/frequency/icon'

const M_PER_MI = 1609.344

/** "Encinitas, California, United States" reads as "Encinitas, California" in a narrow rail. */
function shortPlace(raw: string | null | undefined): string {
  return (raw ?? '').trim().replace(/,\s*(United States|USA|US)$/i, '')
}

/** Home base: the area Near you and the Nearby lens read, and how far they look. Both are one tap from here. */
export async function HomeBasePanel() {
  const profile = await getCachedViewerProfile()
  if (!profile) return null
  const meta = (profile.meta as Record<string, unknown> | null) ?? {}
  const beta = (meta.beta ?? {}) as { location?: { label?: string | null } | null }
  const hasHome = profile.home_lat != null && profile.home_lng != null
  // The pinned home's own label (set with the pin) first; the town typed at beta signup second.
  const town = shortPlace(profile.home_label) || shortPlace(beta.location?.label)
  const label = hasHome ? town || 'Your area' : null
  const miles = Math.max(1, Math.round((profile.feed_radius_m ?? 25000) / M_PER_MI))
  return (
    <section className="fqm-rp fqm-you" aria-label="Home base" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <b>Home base</b>
      </div>
      {label ? (
        <div className="fqm-you-row">
          <FqIcon name="pin" />
          <span className="fqm-grow">
            <span>{label}</span>
            <small>Looking within {miles} mi</small>
          </span>
          <Link href="/settings#location" className="btn sm">
            Change
          </Link>
        </div>
      ) : (
        <div className="fqm-you-row">
          <FqIcon name="pin" />
          <span className="fqm-grow">
            <span>{town || 'Not set yet'}</span>
            <small>{town ? 'Pin it and Near you shows how far things are.' : 'Set your town and Near you shows what is close.'}</small>
          </span>
          <Link href="/settings/profile" className="btn sm pa">
            Set it
          </Link>
        </div>
      )}
    </section>
  )
}

/**
 * Setup, as one line. After Publish an owner's list is the launch overview's 28-step to-do; at the top of every
 * member page it buried the member's own week. It folds to "Your Space: 13 of 28 done, next: Tagline", and opens
 * to the same one list (LaunchGetStartedBox), so there is still one set of numbers.
 */
export async function SetupLine({ profileId }: { profileId: string }) {
  const sections = await loadPostPublishList(profileId)
  if (!sections) return null
  const v = getStartedView(sections)
  if (v.complete) return null
  const next = v.todo[0]
  return (
    <details className="fqm-rp fqm-setup" data-visual-mask="rail-panel">
      <summary>
        <span className="fqm-setup-ring" style={{ '--p': `${Math.round(v.ratio * 100)}%` } as CSSProperties} aria-hidden />
        <span className="fqm-grow">
          <b>Your Space setup</b>
          <small>
            {v.done} of {v.total} done{next ? `, next: ${next.label}` : ''}
          </small>
        </span>
        <FqIcon name="chevron" />
      </summary>
      <LaunchGetStartedBox sections={sections} className="fqm-setup-box" />
    </details>
  )
}

/** How the Feed is tuned: what left the Feed's own column (search, the Story lens, the sort) lives here. */
export function TuneFeedPanel() {
  return (
    <section className="fqm-rp fqm-you" aria-label="Your feed" data-visual-mask="rail-panel">
      <div className="fqm-rp-h">
        <b>Your feed</b>
      </div>
      <Link href="/search?tab=posts" className="fqm-you-link">
        <FqIcon name="search" />
        <span>Search posts</span>
      </Link>
      <Link href="/feed?sort=story" className="fqm-you-link">
        <FqIcon name="page" />
        <span>The community’s story</span>
      </Link>
      <Link href="/settings#feed" className="fqm-you-link">
        <FqIcon name="settings" />
        <span>Feed settings</span>
      </Link>
    </section>
  )
}
