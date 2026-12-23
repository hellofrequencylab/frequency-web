import Link from 'next/link'
import Image from 'next/image'
import { NotebookPen, Camera, PenLine } from 'lucide-react'
import { headers } from 'next/headers'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { relativeTime } from '@/lib/utils'
import { dayInZone, HOME_TZ } from '@/lib/time/zone'
import { capsLabel } from '@/components/ui/caps-label'

// Your Journal — the daily-log face of Capture (§6 Phase 3, ADR-155/156). The feed is the
// community's record of lived experience; this is *your* slice of it, your captured moments
// grouped by day. Reads your own posts (notes / photos / posts) — no new store; a Note is just
// post_type='note' on the posts substrate.

// The bucket is the COMMUNITY's calendar day (HOME_TZ), never the server's. This renders in a
// Server Component, and on Vercel the server clock is UTC — so keying off the server's day filed
// everything captured after ~5pm Pacific under "Yesterday", and shifted the weekday labels with it.
function dayLabel(iso: string): string {
  const d = new Date(iso)
  const day = dayInZone(d, HOME_TZ)
  const today = dayInZone(new Date(), HOME_TZ)
  // Yesterday derived from today's own day string via noon-anchored UTC arithmetic, so a DST
  // change can never make "24 hours ago" land on the wrong calendar day.
  const yesterday = new Date(Date.parse(`${today}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
  if (day === today) return 'Today'
  if (day === yesterday) return 'Yesterday'
  return d.toLocaleDateString(undefined, {
    timeZone: HOME_TZ,
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })
}

type Entry = { id: string; body: string | null; media_urls: string[] | null; post_type: string; created_at: string }

// Journal layout module (ADR-270/294): the member's captured moments grouped by day, newest first
// (the feed as a journal). A self-fetching RSC keyed only on the viewer, so it is a clean standalone
// block; renders nothing for a logged-out viewer (the module contract). The first-capture empty
// state is intentionally part of the block, so an operator who places it always shows a member their
// next step, never a blank surface.
export async function JournalEntries() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase.from('profiles').select('id').eq('auth_user_id', user.id).maybeSingle()
  if (!profile) return null

  // The page's search box (?q=, the Frequency Journal header) reaches a nested module through the
  // x-search header the proxy stamps on every route. LIKE wildcards in the text are escaped.
  const q = (new URLSearchParams((await headers()).get('x-search') ?? '').get('q') ?? '').trim().slice(0, 80)

  // Service role, so no policy runs here and this read is the whole rule: the viewer's OWN top-level
  // rows and five plain columns. That is what lets a person removed from a closed Circle keep the
  // members-only posts they wrote (the database closes those rows to them everywhere else) without
  // a window into the Circle. Do not widen it to replies, reactions, counts or a Circle link.
  // Proof: journal-entries.test.tsx and test/local-db/circles_runner_reads.py section 3.
  const admin = createAdminClient()
  let read = admin
    .from('posts')
    .select('id, body, media_urls, post_type, created_at')
    .eq('author_id', profile.id)
    .is('parent_id', null)
    .is('hidden_at', null)
  if (q) read = read.ilike('body', `%${q.replace(/[\\%_]/g, '\\$&')}%`)
  const { data } = await read.order('created_at', { ascending: false }).limit(60)

  const entries = (data ?? []) as Entry[]

  if (entries.length === 0 && q) {
    return <p className="text-body-sm text-muted">No entries match “{q}”.</p>
  }

  if (entries.length === 0) {
    return (
      <div className="rounded-card border border-dashed border-border bg-surface p-8 text-center">
        <span className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-pill bg-broadcast-bg text-broadcast-strong">
          <Camera className="h-6 w-6" aria-hidden />
        </span>
        <p className="text-body-sm font-semibold text-text">Nothing captured yet</p>
        <p className="mx-auto mt-1 max-w-xs text-body-sm text-muted">
          Tap <strong className="text-text">Capture</strong> to log your first moment: a photo, a note, a hello.
        </p>
      </div>
    )
  }

  // Group consecutive entries by calendar day, preserving recency order.
  const days: { label: string; items: Entry[] }[] = []
  for (const e of entries) {
    const label = dayLabel(e.created_at)
    const last = days[days.length - 1]
    if (last && last.label === label) last.items.push(e)
    else days.push({ label, items: [e] })
  }

  return (
    <div className="space-y-6">
      {days.map((day) => (
        <section key={day.label}>
          <h2 className={capsLabel('mb-2 px-1 text-meta font-bold text-subtle')}>{day.label}</h2>
          <ul className="space-y-2">
            {day.items.map((e) => {
              const hasPhoto = (e.media_urls?.length ?? 0) > 0
              const Icon = e.post_type === 'note' ? NotebookPen : hasPhoto ? Camera : PenLine
              return (
                <li key={e.id} className="flex gap-3 rounded-card border border-border bg-surface p-3">
                  <span className="mt-0.5 inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-pill bg-broadcast-bg text-broadcast-strong">
                    <Icon className="h-3.5 w-3.5" aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className={capsLabel('text-2xs font-medium text-muted')}>
                      {relativeTime(e.created_at)}
                    </p>
                    {e.body && <p className="mt-0.5 whitespace-pre-wrap text-body-sm text-text">{e.body}</p>}
                    {hasPhoto && (
                      <div className="mt-2 overflow-hidden rounded-card border border-border">
                        <Image
                          src={e.media_urls![0]}
                          alt=""
                          width={480}
                          height={320}
                          className="max-h-56 w-full object-cover"
                        />
                      </div>
                    )}
                  </div>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
      <p className="px-1 text-center text-meta text-subtle">
        Your journal lives in the <Link href="/feed" className="text-primary-strong hover:underline">community’s feed</Link> too. Your record is part of the story.
      </p>
    </div>
  )
}
