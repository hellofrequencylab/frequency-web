import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { RowCard } from '@/components/cards/row-card'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { getMyProfileId } from '@/lib/auth'
import { listOperatedSpaces } from '@/lib/spaces/operated'
import { relativeTime } from '@/lib/utils'
import { HOME_TZ } from '@/lib/time/home-zone'
import { notificationHref } from '@/lib/notifications/href'
import { SNOOZE_CHOICES, inboxPath, noticeId, parseInboxCursor, parseInboxView, type NoticeView } from '@/lib/notifications/inbox'
import { countInbox, doneNotice, loadInbox } from '@/lib/notifications/inbox-store'
import { FqFocusPage } from '@/components/frequency/members/shared/focus-page'
import { markAllRead } from '@/app/(main)/notifications/actions'
import { archiveNotice, snoozeNotice, unarchiveNotice, unsnoozeNotice } from './actions'

// /inbox: THE NEWS (LIVE-2526, hub plan 2026-11-24). The same notices as the bell, sorted the way
// Linear's Inbox is: Priority (a tag, a direct message, a to-do handed to you), Other, and the ones you
// snoozed. Done takes a notice out of every view; Snooze hides it for 3 hours, until tomorrow or for a
// week. Plain forms on server actions, so it works before any script loads.
//
// NEWS ONLY (SCAN-1401, owner ruling 2026-11-29 "Today page; Inbox is news only", superseding the
// 2026-11-25 To-dos tab of SCAN-1347). What you owe lives on Today; an old ?view=todos link lands there.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Inbox',
  robots: { index: false, follow: false },
}

const VIEW_LABEL: Record<NoticeView, string> = { priority: 'Priority', other: 'Other', snoozed: 'Snoozed' }
const EMPTY: Record<NoticeView, { title: string; description: string }> = {
  priority: { title: 'Nothing needs you', description: 'When someone tags you, messages you or hands you a to-do, it lands here first.' },
  other: { title: 'You’re caught up', description: 'Replies, RSVPs and updates from your Spaces land here.' },
  snoozed: { title: 'Nothing snoozed', description: 'Snooze a notice and it waits here until its time comes.' },
}

/** When a snoozed notice returns, in the platform's home zone ("Wed 9:00 AM"). */
function backAt(iso: string): string {
  return new Date(iso).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit', timeZone: HOME_TZ })
}

export default async function InboxPage({ searchParams }: { searchParams?: Promise<Partial<Record<'view' | 'before' | 'done' | 'unread', string | string[]>>> }) {
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in?next=/inbox')
  const params = (await searchParams) ?? {}
  const asked = parseInboxView(params.view)
  // An old To-dos link goes to Today: the first Space you run. Someone who runs none has no to-do list
  // of their own to land on, so they get the news.
  if (asked === 'todos') {
    const [first] = await listOperatedSpaces(profileId)
    redirect(first ? `/spaces/${first.slug}/settings/today` : '/inbox')
  }
  const view: NoticeView = asked
  const now = new Date()
  const before = parseInboxCursor(params.before)
  const [load, totals, done] = await Promise.all([loadInbox(view, before, now), countInbox(now), doneNotice(noticeId(params.done))])
  const items = load.kind === 'ok' ? load.items : []
  const next = load.kind === 'ok' ? load.next : null
  const counts = totals?.views ?? { priority: 0, other: 0, snoozed: 0 }
  const unread = totals?.unread ?? 0
  const here = (
    <>
      <input type="hidden" name="view" value={view} />
      {before && <input type="hidden" name="before" value={`${before.at}~${before.id}`} />}
    </>
  )

  const tabs = (
    <nav className="row wrap" aria-label="Inbox views" style={{ gap: 8 }}>
      {(Object.keys(VIEW_LABEL) as NoticeView[]).map((v) => (
        <Button key={v} asChild size="sm" variant={v === view ? 'secondary' : 'ghost'}>
          <Link href={inboxPath({ view: v })} aria-current={v === view ? 'page' : undefined}>
            {VIEW_LABEL[v]}
            {counts[v] > 0 ? ` (${counts[v]})` : ''}
          </Link>
        </Button>
      ))}
      {/* Moved here from /notifications when the two pages became one (SCAN-1348). */}
      {unread > 0 && (
        <form action={markAllRead}>
          <Button type="submit" variant="ghost" size="sm">
            Mark all as read
          </Button>
        </form>
      )}
      <Button asChild variant="ghost" size="sm">
        <Link href="/settings/notifications">Manage</Link>
      </Button>
    </nav>
  )

  const content =
    load.kind === 'error' ? (
      <EmptyState variant="error" title="Your Inbox did not load" description="Something broke on our end. Refresh in a moment, or use the bell in the header." />
    ) : items.length === 0 ? (
      before ? (
        <EmptyState variant="cleared" title="Nothing older" description="You have reached the end of this list." />
      ) : (
        <EmptyState variant="cleared" title={EMPTY[view].title} description={EMPTY[view].description} />
      )
    ) : (
      <ul className="space-y-2" aria-label={`${VIEW_LABEL[view]} notices`}>
        {items.map((n) => (
          <li key={n.id}>
            <RowCard
              href={notificationHref(n)}
              title={
                <>
                  {n.actor ? `${n.actor.display_name} ` : ''}
                  {n.body}
                </>
              }
              badge={n.read_at ? undefined : <Badge tone="primary">New</Badge>}
              meta={
                view === 'snoozed' && n.snoozed_until ? (
                  <>Back {backAt(n.snoozed_until)}</>
                ) : (
                  <time dateTime={n.created_at}>{relativeTime(n.created_at)}</time>
                )
              }
              dimmed={Boolean(n.read_at)}
              actions={
                <>
                  {view === 'snoozed' ? (
                    <form action={unsnoozeNotice}>
                      <input type="hidden" name="id" value={n.id} />
                      <Button type="submit" size="sm" variant="ghost">
                        Bring back
                      </Button>
                    </form>
                  ) : (
                    <>
                      <span className="self-center text-meta text-subtle" aria-hidden="true">Snooze</span>
                      {SNOOZE_CHOICES.map((c) => (
                        <form key={c.key} action={snoozeNotice}>
                          <input type="hidden" name="id" value={n.id} />
                          <input type="hidden" name="for" value={c.key} />
                          <Button type="submit" size="sm" variant="ghost" aria-label={`Snooze for ${c.label.toLowerCase()}`}>
                            {c.label}
                          </Button>
                        </form>
                      ))}
                    </>
                  )}
                  <form action={archiveNotice}>
                    <input type="hidden" name="id" value={n.id} />
                    {!n.read_at && <input type="hidden" name="unread" value="1" />}
                    {here}
                    <Button type="submit" size="sm" variant="secondary">
                      Done
                    </Button>
                  </form>
                </>
              }
            />
          </li>
        ))}
      </ul>
    )

  return (
    <FqFocusPage kicker="You" title="Inbox" meta="News from your Spaces and the people in them. Priority is where someone named you. Your to-dos are on Today." actions={tabs}>
      <div className="space-y-4">
        {done && (
          <form action={unarchiveNotice} className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3">
            <input type="hidden" name="id" value={done.id} />
            {params.unread === '1' && <input type="hidden" name="unread" value="1" />}
            {here}
            <p role="status" className="min-w-0 truncate text-body-sm text-text">Done{done.body ? `: ${done.body}` : '.'}</p>
            <Button type="submit" size="sm" variant="secondary">
              Undo
            </Button>
          </form>
        )}
        {content}
        {(before || next) && (
          <nav className="flex flex-wrap gap-2" aria-label="Inbox pages">
            {before && (
              <Button asChild size="sm" variant="ghost">
                <Link href={inboxPath({ view })}>Back to the start</Link>
              </Button>
            )}
            {next && (
              <Button asChild size="sm" variant="secondary">
                <Link href={inboxPath({ view, before: next })}>{view === 'snoozed' ? 'Load more' : 'Load older'}</Link>
              </Button>
            )}
          </nav>
        )}
      </div>
    </FqFocusPage>
  )
}
