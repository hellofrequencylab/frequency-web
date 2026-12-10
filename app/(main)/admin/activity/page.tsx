import Link from 'next/link'
import {
  Activity,
  BookOpen,
  CalendarCheck,
  CalendarDays,
  CalendarPlus,
  CircleDot,
  CreditCard,
  Gift,
  Globe,
  GraduationCap,
  Heart,
  MessageSquare,
  MessagesSquare,
  Package,
  ShoppingBag,
  Sparkles,
  Store,
  Ticket,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { requireAdmin } from '@/lib/admin/guard'
import { AdminTemplate } from '@/components/templates'
import { StatCard } from '@/components/ui/stat-card'
import { SectionHeader } from '@/components/ui/section-header'
import { SegmentedLinks } from '@/components/ui/segmented-control'
import { EmptyState } from '@/components/ui/empty-state'
import { Badge } from '@/components/ui/badge'
import { HOME_TZ } from '@/lib/time/home-zone'
import { cn } from '@/lib/utils'
import {
  activityFilter,
  activityWindow,
  loadActivityFeed,
  type ActivityIcon,
  type ActivityItem,
  type ActivityKind,
  type ActivityLink,
} from '@/lib/admin/activity-feed'

// /admin/activity (LIVE-3450): what is happening on the site, newest first. Sales and new content are
// highlighted (the owner's ask); every name and thing links to its page. Read-only and staff-only. The
// Console wears the Frequency admin kit only: no Space theme reaches this page.
export const dynamic = 'force-dynamic'

export const metadata = { title: 'Activity' }

const ICONS: Record<ActivityIcon, LucideIcon> = {
  ticket: Ticket,
  order: ShoppingBag,
  gift: Gift,
  plan: CreditCard,
  space: Store,
  circle: CircleDot,
  event: CalendarPlus,
  product: Package,
  course: BookOpen,
  post: MessageSquare,
  reply: MessagesSquare,
  website: Globe,
  signup: UserPlus,
  rsvp: CalendarCheck,
  join: Users,
  follow: Heart,
  enroll: GraduationCap,
  booking: CalendarDays,
}

const money = (cents: number) =>
  (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 === 0 ? 0 : 2 })

const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: HOME_TZ })
const dayLabel = (iso: string) => {
  const key = dayKey(iso)
  const today = dayKey(new Date().toISOString())
  const yesterday = dayKey(new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString())
  if (key === today) return 'Today'
  if (key === yesterday) return 'Yesterday'
  return new Date(iso).toLocaleDateString('en-US', { timeZone: HOME_TZ, weekday: 'long', month: 'short', day: 'numeric' })
}
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: HOME_TZ, hour: 'numeric', minute: '2-digit' })

function Named({ link, strong }: { link: ActivityLink | null; strong?: boolean }) {
  if (!link) return null
  const cls = strong ? 'font-semibold text-text' : 'text-text'
  return link.href ? (
    <Link href={link.href} className={cn(cls, 'underline-offset-2 hover:underline')}>
      {link.label}
    </Link>
  ) : (
    <span className={cls}>{link.label}</span>
  )
}

function Row({ item }: { item: ActivityItem }) {
  const Icon = ICONS[item.icon] ?? Activity
  const sale = item.kind === 'sale'
  const content = item.kind === 'content'
  return (
    <li
      className={cn(
        'flex gap-3 rounded-card border px-3 py-3 sm:px-4',
        sale ? 'border-success/30 bg-success-bg' : content ? 'border-primary-bg bg-primary-bg/40' : 'border-transparent',
      )}
    >
      <span
        aria-hidden
        className={cn(
          'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
          sale ? 'bg-success text-on-success' : content ? 'bg-primary-bg text-primary-strong' : 'bg-surface-elevated text-muted',
        )}
      >
        <Icon className="size-4" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-body-sm text-muted [overflow-wrap:anywhere]">
          {item.actor && (
            <>
              <Named link={item.actor} strong />{' '}
            </>
          )}
          {item.verb} <Named link={item.subject} strong={sale || content} />
          {item.where && (
            <>
              {' '}
              <span className="text-muted">·</span> <Named link={item.where} />
            </>
          )}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          {sale && <Badge tone="success" size="sm">Sale</Badge>}
          {content && <Badge tone="primary" size="sm">New</Badge>}
          {item.note && <Badge size="sm">{item.note}</Badge>}
          <span className="text-meta text-muted">{timeOf(item.at)}</span>
        </div>
      </div>
      {item.amountCents !== null && item.amountCents > 0 && (
        <p className={cn('shrink-0 text-body-sm tabular-nums', sale ? 'font-semibold text-success' : 'text-muted')}>{money(item.amountCents)}</p>
      )}
    </li>
  )
}

const SHOW: { key: ActivityKind | null; label: string }[] = [
  { key: null, label: 'Everything' },
  { key: 'sale', label: 'Sales' },
  { key: 'content', label: 'New content' },
  { key: 'people', label: 'People' },
]

export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<{ days?: string; show?: string }> }) {
  await requireAdmin('admin')
  const query = await searchParams
  const days = activityWindow(query.days)
  const filter = activityFilter(query.show)
  const everything = await loadActivityFeed({ days, filter: null })
  const items = filter ? everything.items.filter((i) => i.kind === filter) : everything.items

  const sales = everything.items.filter((i) => i.kind === 'sale')
  const salesTotal = sales.reduce((sum, i) => sum + (i.amountCents ?? 0), 0)
  const count = (k: ActivityKind, icon?: ActivityIcon) => everything.items.filter((i) => i.kind === k && (!icon || i.icon === icon)).length
  const span = days === 1 ? 'the last 24 hours' : `the last ${days} days`

  const href = (d: number, s: ActivityKind | null) => {
    const p = new URLSearchParams()
    if (d !== 7) p.set('days', String(d))
    if (s) p.set('show', s)
    const q = p.toString()
    return q ? `/admin/activity?${q}` : '/admin/activity'
  }

  const groups: { key: string; label: string; rows: ActivityItem[] }[] = []
  for (const item of items) {
    const key = dayKey(item.at)
    const last = groups[groups.length - 1]
    if (last && last.key === key) last.rows.push(item)
    else groups.push({ key, label: dayLabel(item.at), rows: [item] })
  }

  return (
    <AdminTemplate
      eyebrow="Platform"
      title="Activity"
      description={`Everything happening on Frequency in ${span}, newest first. Sales and new content are highlighted; tap any name to open it.`}
      width="wide"
    >
      <div className="space-y-8">
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Sales" value={sales.length} icon={CreditCard} detail={salesTotal > 0 ? `${money(salesTotal)} taken` : 'None yet'} href={href(days, 'sale')} />
          <StatCard label="New content" value={count('content')} icon={Sparkles} detail="Spaces, Circles, events, posts, products, courses" href={href(days, 'content')} />
          <StatCard label="Sign-ups" value={count('people', 'signup')} icon={UserPlus} detail="New accounts" href={href(days, 'people')} />
          <StatCard label="RSVPs and joins" value={count('people', 'rsvp') + count('people', 'join') + count('people', 'follow')} icon={CalendarCheck} detail="Going, Circle joins, Space follows" href={href(days, 'people')} />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <SegmentedLinks label="What to show" activeHref={href(days, filter)} links={SHOW.map((s) => ({ href: href(days, s.key), label: s.label }))} />
          <SegmentedLinks
            label="How far back"
            activeHref={href(days, filter)}
            links={[
              { href: href(1, filter), label: '24 hours' },
              { href: href(7, filter), label: '7 days' },
              { href: href(30, filter), label: '30 days' },
            ]}
          />
        </div>

        {everything.unreadable.length > 0 && (
          <p className="text-body-sm text-muted">Some sources could not be read, so this list may be partial: {everything.unreadable.join(', ')}.</p>
        )}

        {groups.length === 0 ? (
          <EmptyState
            variant="first-use"
            icon={Activity}
            title={filter === 'sale' ? 'No sales in this window' : 'Nothing happened in this window'}
            description="Try a longer window. Sign-ups, RSVPs, posts, new Spaces and sales show up here as they happen."
          />
        ) : (
          groups.map((g) => (
            <section key={g.key} aria-labelledby={`act-${g.key}`}>
              <SectionHeader id={`act-${g.key}`} title={g.label} count={g.rows.length} />
              <ul className="flex flex-col gap-2">
                {g.rows.map((item) => (
                  <Row key={item.id} item={item} />
                ))}
              </ul>
            </section>
          ))
        )}
      </div>
    </AdminTemplate>
  )
}
