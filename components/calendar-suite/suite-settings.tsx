'use client'

import Link from 'next/link'
import { useState } from 'react'
import { CalendarSubscribeMenu } from '@/components/events/calendar-subscribe-menu'
import { Button } from '@/components/ui/button'
import { DayNotesField } from '@/app/(main)/spaces/[slug]/settings/calendar/day-notes-field'
import { CalendarSyncSoon } from '@/app/(main)/spaces/[slug]/settings/calendar/calendar-sync-soon'
import { SkyMarkersField } from '@/app/(main)/spaces/[slug]/settings/calendar/sky-markers-field'
import { SpaceTimeZoneField } from '@/app/(main)/spaces/[slug]/settings/calendar/space-time-zone-field'
import { rotatePrivateCalendarFeed } from '@/app/(main)/spaces/[slug]/settings/calendar/plan-actions'
import { isError } from '@/lib/action-result'
import type { DayNote } from '@/lib/calendar/day-notes'
import { SuiteSheet } from './suite-sheet'

// CALENDAR SETTINGS (README 1.8, the gear in the header; SCAN-1456). Four rows: the Space's time zone,
// the sky, day notes, and Subscribe (the calendar in Google or Apple, and the two feed links). Each
// still saves through the calendar's own gated action. The sync rows show only once two-way sync is
// switched on, so the sheet never lists what cannot be used. Manage events is one link at the foot.

export function SuiteSettings({
  slug,
  canEdit,
  timeZone,
  skyOn,
  notes,
  publicFeedUrl,
  teamFeedUrl,
  webcalUrl,
  brandName,
  syncOn,
  say,
  onClose,
}: {
  slug: string
  canEdit: boolean
  /** The Space's stored zone, or null when it has never said. */
  timeZone: string | null
  skyOn: boolean
  notes: DayNote[]
  publicFeedUrl: string
  /** The team feed's address, made on first ask. Resolves to null when it could not be made. */
  teamFeedUrl: () => Promise<string | null>
  /** The public feed as a webcal address, for the Subscribe button. */
  webcalUrl: string
  brandName: string
  /** Two-way sync is switched on, so its rows are worth showing. */
  syncOn: boolean
  say: (line: string, tone: 'success' | 'danger' | 'neutral') => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)

  const copy = async (url: string, done: string) => {
    try {
      await navigator.clipboard.writeText(url)
      say(done, 'success')
    } catch {
      say(`Your browser would not copy it. The link is ${url}`, 'danger')
    }
  }
  const copyTeam = async () => {
    setBusy(true)
    const url = await teamFeedUrl()
    setBusy(false)
    if (!url) {
      say('The team feed could not be made. Try again in a moment.', 'danger')
      return
    }
    await copy(url, 'Private team feed copied. Keep it to your team.')
  }
  // A new team link retires the old one, for when it has leaked (it moved here from the old Plans drawer).
  const rotateTeam = async () => {
    setBusy(true)
    const res = await rotatePrivateCalendarFeed(slug)
    setBusy(false)
    if (isError(res)) {
      say(res.error, 'danger')
      return
    }
    await copy(`${window.location.origin}/calendar/private/${res.data.token}`, 'New team feed copied. The old link no longer works.')
  }

  return (
    <SuiteSheet title="Calendar settings" line="How this calendar reads and where it goes" onClose={onClose}>
      <div className="cal-settings">
        <section aria-labelledby="cal-set-time">
          <p className="cal-caps" id="cal-set-time">Time zone</p>
          <SpaceTimeZoneField slug={slug} timeZone={timeZone} canEdit={canEdit} />
        </section>
        <section aria-labelledby="cal-set-sky">
          <p className="cal-caps" id="cal-set-sky">Sky markers</p>
          <SkyMarkersField slug={slug} enabled={skyOn} canEdit={canEdit} />
        </section>
        <section aria-labelledby="cal-set-notes">
          <p className="cal-caps" id="cal-set-notes">Day notes</p>
          <DayNotesField slug={slug} notes={notes} canEdit={canEdit} />
        </section>
        <section aria-labelledby="cal-set-feeds">
          <p className="cal-caps" id="cal-set-feeds">Subscribe</p>
          <div className="cal-set-feeds">
            <CalendarSubscribeMenu
              httpsUrl={publicFeedUrl}
              webcalUrl={webcalUrl}
              title={`${brandName} in your calendar`}
              description={`Subscribe once and ${brandName}'s events show up in Google or Apple Calendar, and stay current on their own.`}
              buttonClassName="btn sm"
              align="start"
            />
            <Button type="button" size="sm" variant="secondary" onClick={() => copy(publicFeedUrl, 'Public feed link copied')}>
              Copy public feed
            </Button>
            {canEdit ? (
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={copyTeam}>
                Copy team feed
              </Button>
            ) : null}
            {canEdit ? (
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={rotateTeam}>
                New team link
              </Button>
            ) : null}
          </div>
          {syncOn ? <CalendarSyncSoon slug={slug} /> : null}
        </section>
        {canEdit ? (
          <p className="cal-as">
            <Link className="underline underline-offset-2" href={`/spaces/${slug}/settings/calendar?desk=events`}>
              Manage events
            </Link>
            : duplicate, cancel or delete an event.
          </p>
        ) : null}
      </div>
    </SuiteSheet>
  )
}
