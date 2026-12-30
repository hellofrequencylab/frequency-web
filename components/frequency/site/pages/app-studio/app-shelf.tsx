'use client'

import Link from 'next/link'
import { useState, useSyncExternalStore } from 'react'
import {
  CreditCard, ArrowUpRight, X, Info, Pin, PinOff, SlidersHorizontal, Search, CircleUserRound, CalendarDays, Users,
  Store, MessagesSquare, QrCode, Workflow, ContactRound, CalendarClock, Route, Orbit, Columns3,
  ShoppingBag, CalendarCheck, BadgeCheck, PanelsTopLeft, BookOpen, Stamp, Radio, Images,
  ChartNoAxesCombined, HandHeart, Megaphone, MapPinned, ScanFace, Handshake, Network, Headphones,
  House, Wallet, ReceiptText, UserRoundPlus, CircleHelp, Nfc, GraduationCap, Eclipse, PackageOpen, type LucideIcon,
} from 'lucide-react'
import { intentFor, intentHref, type AppIntent } from '@/lib/apps/intent'
import { PRODUCTS, type Destination, type DestinationId, searchApps, businessGroups, appIds, appSlug } from '@/lib/apps/products'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import type { TileStat, TileStats, HomePulse } from '@/lib/apps/tile-stats'
import { Illustration } from '../tools/illustration'
import { artFor } from '../tools/app-art'
import './studio.css'
import './app-shelf-art.css'

const icons: Record<DestinationId, LucideIcon> = {
  events: CalendarDays, circles: Users, market: Store, messages: MessagesSquare, qr: QrCode, maps: Workflow,
  spot: ContactRound, time: CalendarClock, learn: Route, chart: Orbit, sales: Columns3, shop: ShoppingBag,
  cards: CreditCard, book: CalendarCheck, members: BadgeCheck, web: PanelsTopLeft, program: BookOpen, loyal: Stamp,
  audio: Radio, media: Images, insight: ChartNoAxesCombined, give: HandHeart, drive: Megaphone,
  hunt: MapPinned, door: ScanFace, partner: Handshake, network: Network, pass: Stamp, listen: Headphones,
  housing: House, match: UserRoundPlus, guide: CircleHelp, device: Nfc, chat: MessagesSquare,
  academy: GraduationCap, matrix: Eclipse, team: Users, orders: PackageOpen,
  staff: Users, home: House, money: Wallet, billing: ReceiptText, publishing: BookOpen,
}

function subscribe(callback: () => void) {
  window.addEventListener('storage', callback)
  window.addEventListener('frequency-pins', callback)
  return () => {
    window.removeEventListener('storage', callback)
    window.removeEventListener('frequency-pins', callback)
  }
}
function readPins(key: string) {
  try { return localStorage.getItem(key) ?? '' } catch { return '' }
}
/** Eight weekly bars, the newest lit. Decorative: the number beside it carries the meaning. */
function Weeks({ weeks }: { weeks: number[] }) {
  const top = Math.max(1, ...weeks)
  return (
    <svg className="fq-weeks" viewBox="0 0 64 24" aria-hidden="true" focusable="false">
      {weeks.map((v, i) => {
        const h = v ? Math.max(3, Math.round(v / top * 22)) : 1.5
        return <rect key={i} x={i * 8 + 1} y={24 - h} width="6" height={h} rx="1.5" data-now={i === weeks.length - 1 || undefined} />
      })}
    </svg>
  )
}
function Stat({ stat }: { stat: TileStat }) {
  return (
    <span className="fq-stat">
      <span className="fq-stat-n">{stat.value}</span>
      <span className="fq-stat-l">{stat.label}</span>
      {stat.weeks && stat.weeks.some(Boolean) && <Weeks weeks={stat.weeks} />}
      {stat.meter !== undefined && <span className="fq-meter" aria-hidden="true"><i style={{ inlineSize: stat.meter + '%' }} /></span>}
    </span>
  )
}
const PULSE = [
  { key: 'streak', label: 'day practice streak', href: '/practices', tone: 'ember' },
  { key: 'going', label: 'gatherings you’re going to', href: '/events', tone: 'sun' },
  { key: 'circles', label: 'circles you’re in', href: '/circles', tone: 'sea' },
  { key: 'unread', label: 'unread messages', href: '/messages', tone: 'sky' },
] as const
/** The member's week at a glance, above the apps. Only real numbers; a missing source hides its card. */
function Pulse({ pulse }: { pulse: HomePulse }) {
  const cards = PULSE.filter(c => pulse[c.key] !== null)
  if (!cards.length) return null
  return (
    <section className="fq-pulse" aria-label="Your week">
      {cards.map(c => (
        <Link key={c.key} prefetch={false} href={c.href} className="fq-pulse-card" data-tone={c.tone}>
          <span className="fq-pulse-n">{(pulse[c.key] ?? 0).toLocaleString('en-US')}</span>
          <span className="fq-pulse-l">{c.label}</span>
        </Link>
      ))}
    </section>
  )
}

export function AppShelf({ intent, entries, scope, spaces, current, home, embedded = false, showOverviews = false, stats = {}, pulse }: {
  intent?: AppIntent
  entries: Destination[]
  scope: string
  spaces: { slug: string; name: string }[]
  current: string
  home: string | null
  embedded?: boolean
  showOverviews?: boolean
  /** Live counts per tile (personal launcher only). */
  stats?: TileStats
  pulse?: HomePulse
}) {
  const [term, setTerm] = useState('')
  const [filter, setFilter] = useState('All')
  const [sessionPins, setSessionPins] = useState<string[] | null>(null)
  const key = 'frequency.apps.pins.v1.' + scope
  const saved = useSyncExternalStore(subscribe, () => readPins(key), () => '')
  const pinnedIds = (sessionPins ?? saved.split(',')).map(id=>{
    if (!current && id==='qr') return 'cards'
    if (current && id==='sales') return 'messages'
    if (current && id==='loyal') return 'door'
    return id
  })
  const pins = entries.filter(r=>pinnedIds.includes(r.id)).map(r=>r.id)
  const rows = searchApps(entries, term, filter, pins)
  const groups = new Map<string, Destination[]>()
  for (const row of rows) {
    if (row.section==='Included') continue
    const business = businessGroups.find(group=>group.ids.some(id=>id===row.id))
    const name = filter==='Pinned' || term.trim() ? 'Apps' :
      row.section==='Business' ? business?.title ?? 'Business' : row.section
    const bucket = groups.get(name) ?? []
    bucket.push(row)
    groups.set(name, bucket)
  }
  const builtIn = rows.filter(row=>row.section==='Included')
  const update = (id: DestinationId) => {
    const next = pins.includes(id) ? pins.filter(item=>item!==id) : [...pins, id]
    try {
      localStorage.setItem(key, next.join(','))
      setSessionPins(null)
      window.dispatchEvent(new Event('frequency-pins'))
    } catch { setSessionPins(next) }
  }
  const requested = intentFor(entries, intent)
  const currentName = spaces.find(s=>s.slug===current)?.name ?? 'Personal'
  function tile(row:Destination) {
    const Glyph=icons[row.id]
    const overview = showOverviews && appIds.find(id => id === row.id)
    const active=pins.includes(row.id)
    const Mark=active?PinOff:Pin
    const links=row.links ?? []
    const workspaces=row.id==='messages' ? links.filter(item=>['Inbox','Sales Flow'].includes(item.label)) : []
    const tools=links.length>1 ? links.filter(item=>!workspaces.includes(item)) : []
    const searching=!!term.trim()
    const art=artFor(row.id)
    const stat=stats[row.id]
    return (
      <article key={row.id} className="fq-tool" data-family={row.section} data-art={art ? '' : undefined}>
        <Link href={row.href} prefetch={false} className="fq-main">
          {art && <span className="fq-art"><Illustration id={art} crop /></span>}
          <span className="fq-icon"><Glyph size={22} strokeWidth={1.7} aria-hidden /></span>
          <span className="fq-title">{row.name}<ArrowUpRight size={16} aria-hidden /></span>
          <span className="fq-sub">{row.summary}</span>
          {stat && <Stat stat={stat} />}
        </Link>
        <button type="button" className="fq-pin" aria-label={(active?'Unpin ':'Pin ')+row.name}
          aria-pressed={active} title={active?'Unpin from this browser':'Pin in this browser'} onClick={()=>update(row.id)}>
          <Mark size={17} aria-hidden />
        </button>
          {overview && embedded && <a href={'#about/'+appSlug(overview)} className="fq-overview"
          aria-label={'About '+row.name} title={'About '+row.name}>
          <Info size={18} aria-hidden />
        </a>}
        {overview && !embedded && <Link prefetch={false} href={'/build/apps/'+appSlug(overview)} className="fq-overview"
          aria-label={'About '+row.name} title={'About '+row.name}>
          <Info size={18} aria-hidden />
        </Link>}
        {workspaces.length>0 && <div className="fq-workspaces">
          {workspaces.map(item=><Link prefetch={false} key={item.href} href={item.href}>{item.label}</Link>)}
        </div>}
        {tools.length>0 && <details className="fq-links" key={searching?'results':'browse'} open={searching || undefined}>
          <summary aria-label={row.name+' shortcuts'}>{tools.length} {tools.length===1?'shortcut':'shortcuts'}</summary>
          {tools.map(item=><Link prefetch={false} href={item.href} key={item.label}>{item.label}<ArrowUpRight size={15} aria-hidden /></Link>)}
        </details>}
      </article>
    )
  }
  return (
    <section className="fq-studio" aria-label="Application library">
      <div className="fq-bar">
        <div className="fq-field">
          <Search size={18} aria-hidden />
          <Input variant="seamless" aria-label="Find a tool" type="search" placeholder="Find a tool or task" value={term} onChange={e=>setTerm(e.target.value)} />
          {term && <button type="button" aria-label="Clear search" onClick={()=>setTerm('')}><X size={18} aria-hidden/></button>}
        </div>
        {spaces.length>0 && <label className="fq-field fq-scope">
          <CircleUserRound size={18} aria-hidden />
          <Select variant="seamless" aria-label="Choose personal or Space tools" value={current}
            onChange={e=>{window.location.assign(intentHref(intent, e.target.value))}}>
            <option value="">Personal</option>
            {spaces.map(s=><option key={s.slug} value={s.slug}>{s.name}</option>)}
          </Select>
        </label>}
      </div>
      {pulse && !intent && !term.trim() && filter==='All' && <Pulse pulse={pulse} />}
      {intent && <section className="my-5 border-y border-border py-5" aria-label="Your selected app">
        <h2>{PRODUCTS[intent][0]} · {currentName}</h2>
        {requested ? <>
          <p className="fq-context">{requested.summary}</p>
          <div className="flex flex-wrap gap-x-5">
            {(requested.links?.length ? requested.links.slice(0,3) : [{label:requested.name,href:requested.href}]).map((item,index)=>
              <Link key={item.href} prefetch={false} href={item.href} className="inline-flex min-h-11 items-center gap-1 font-semibold text-primary hover:underline">
                {index===0 && 'Open '}{item.label} <ArrowUpRight size={16} aria-hidden/>
              </Link>)}
          </div>
        </> : <>
          <p className="fq-context">This app isn’t available here. {spaces.length ?
            'Use the account menu above to check another workspace.' :
            'Check that you signed in with the account that has access.'}</p>
          <Link prefetch={false} href="/tools" className="inline-flex min-h-11 items-center font-semibold text-primary hover:underline">Back to all tools</Link>
        </>}
      </section>}
      <div className="fq-pills" role="group" aria-label="Filter tools">
        {['All', 'Apps', 'Built in', 'Pinned'].map(section=>(
          <button type="button" key={section} onClick={()=>setFilter(section)} aria-pressed={filter===section}>
            {section==='Pinned' && <Pin size={14} aria-hidden/>}{section}{section==='Pinned'?' · '+pins.length:''}
          </button>
        ))}
      </div>
      <div className="fq-divider">
        <span role="status">{currentName}
          {filter!=='Built in' && <> · {rows.length-builtIn.length} {rows.length-builtIn.length===1?'app':'apps'}</>}
          {filter!=='Apps' && <> · {builtIn.length} built in</>}</span>
        {home && <Link prefetch={false} href={home}><SlidersHorizontal size={14} aria-hidden/>Manage Space</Link>}
      </div>
      {sessionPins && <p role="status">Browser storage is unavailable. Pins will last until you leave.</p>}
      {groups.size>0 && <section className="fq-apps">
        <h2>Apps</h2>
        {[...groups].map(([name,items])=><div key={name}>
          {name!=='Apps' && <h3>{name}</h3>}
          <div className="fq-grid">{items.map(tile)}</div>
        </div>)}
      </section>}
      {builtIn.length>0 && <section className="fq-builtin">
        <h2>Built in</h2>
        <p className="fq-context">These tools come with {current?'your Space':'your account'}.</p>
        <div>{builtIn.map(tile)}</div>
      </section>}
      {rows.length===0 && <div className="fq-empty">
        <strong>{filter==='Pinned'&&!pins.length?'Pin a favorite to keep it here.':'No matching tools.'}</strong>
        <button type="button" className="fq-action" onClick={()=>{setTerm('');setFilter('All')}}>Show all tools</button>
      </div>}
      <p className="fq-caption">Pins stay in this browser. Each Space has its own set.</p>
    </section>
  )
}
