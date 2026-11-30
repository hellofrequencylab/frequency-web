import type { CSSProperties, ReactNode } from 'react'
import { Award, Briefcase, CalendarDays, Eye, Heart, Mail, MapPin, MessageCircle, Star, Tag, Users, type LucideIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { capsLabel } from '@/components/ui/caps-label'
import { NewWorldKitDoor } from '@/components/spotlight/new-world-kit-layouts'
import { siteSkinCss } from '@/components/sites/site-skin-css'
import { BlockRender } from '@/lib/page-editor/block-render'
import { config } from '@/lib/page-editor/config'
import type { Data } from '@/lib/page-editor/types'
import { newWorldAccentVars } from '@/lib/theme/new-world'
import type { KitOverview, KitOverviewRow } from '@/lib/theme/new-world-kit-overview'
import { KitOverviewFrame } from './kit-overview-frame'

// THE KIT OVERVIEW MATRIX (BLD-214A; design handoff "Kit Overview"). One row per function: the tool, the label and why on
// the left; the kit's own website section in a 1280 frame in the middle; the Spotlight door, the Space tab and the email on
// the right. A function the kit has off keeps its row, dimmed, with the reason in place of the surfaces: never an empty frame.
// THEME FENCE: this is Frequency admin chrome. Only the framed previews wear New World. The website sheet is printed once,
// inert (`media="not all"`), and each frame turns its own copy on inside its own document (kit-overview-frame.tsx).

const ICON: Record<KitOverviewRow['icon'], LucideIcon> = {
  calendar: CalendarDays, tag: Tag, star: Star, briefcase: Briefcase, users: Users, heart: Heart, award: Award, mail: Mail, eye: Eye, pin: MapPin, message: MessageCircle,
}

/** The phone viewport a frame falls back to when its column is a phone's. */
const PHONE = 390

const caption = capsLabel('text-2xs font-semibold text-muted', 'wider')

function Caption({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return <div className={`mb-2 flex justify-between gap-3 ${caption}`}><span>{children}</span>{aside && <span>{aside}</span>}</div>
}

/** One website section, exactly as a New World site draws it: the site root's attributes, the Tide accent, the real block. */
function SiteSection({ row, register }: { row: KitOverviewRow; register: KitOverview['register'] }) {
  if (!row.block) return null
  const type = row.block.type
  const data = { root: {}, content: [{ type, props: { ...(config.components[type]?.defaultProps ?? {}), ...row.block.props, id: `kit-overview-${row.id}` } }] } as unknown as Data
  return (
    <div data-site-root="" data-house-site="" data-house-fonts="house" data-house-theme="new-world" data-th={register} className="hs-root" style={newWorldAccentVars(null) as CSSProperties}>
      <BlockRender config={config} data={data} />
    </div>
  )
}

function Why({ row, kit, as: Heading = 'h2' }: { row: KitOverviewRow; kit: string; as?: 'h2' | 'h3' }) {
  const Icon = ICON[row.icon]
  return (
    <div data-kit-why="" className={row.on ? undefined : 'opacity-70'}>
      <Badge size="sm" icon={<Icon size={14} strokeWidth={1.75} aria-hidden />}>{row.tool}</Badge>
      <Heading className={`mt-3 text-card-title font-semibold ${row.on ? 'text-text' : 'text-muted'}`}>{row.label}</Heading>
      <p className="mt-1.5 text-body text-muted">{row.why}</p>
      {!row.on && <span className="sr-only">Off in {kit}.</span>}
    </div>
  )
}

function WebsiteBlock({ row, register, width }: { row: KitOverviewRow; register: KitOverview['register']; width: number }) {
  return (
    <div data-kit-surface="website" className="min-w-0">
      <Caption aside={width === PHONE ? `${PHONE} frame` : `${width} frame, ${PHONE} on a phone`}>Website block</Caption>
      <div className="overflow-hidden rounded-card border border-border lift-1">
        {row.block
          ? <KitOverviewFrame width={width} phoneWidth={PHONE} title={`${row.label}: website block, ${width} wide`}><SiteSection row={row} register={register} /></KitOverviewFrame>
          : <p className="px-5 py-4 text-body text-muted">This kit turns the function on but none of its pages carries the section yet.</p>}
      </div>
    </div>
  )
}

function Surfaces({ row, overview, sheet }: { row: KitOverviewRow; overview: KitOverview; sheet: boolean }) {
  const accent = newWorldAccentVars(null)['--color-primary']
  return (
    <>
      <div data-kit-surface="door" className="min-w-0">
        <Caption>Spotlight door</Caption>
        {row.door
          ? <NewWorldKitDoor door={row.door} accent="tide" register={overview.register} sheet={sheet} />
          : <p className="rounded-card bg-surface-elevated px-4 py-3 text-body-sm text-muted">No door. The Spotlight does not link to this function.</p>}
      </div>
      <div data-kit-surface="tab" className="min-w-0">
        <Caption>Space tab · Frequency frame</Caption>
        <div className="rounded-card border border-border bg-surface px-3.5 pb-3.5 pt-1 lift-1" style={{ ['--kit-overview-accent' as string]: accent }}>
          <div className="flex gap-4 border-b border-border text-body-sm font-semibold text-muted">
            <span className="py-2.5">Home</span>
            <span data-kit-tab="" className="py-2.5 text-text shadow-[inset_0_-2px_0_var(--kit-overview-accent)]">{row.tab}</span>
            <span className="py-2.5">About</span>
          </div>
          {row.door && (
            <>
              <p className="pt-3 text-body-sm font-semibold text-text">{row.door.title}</p>
              <p className="mt-0.5 truncate text-body-sm text-muted">{row.door.meta}</p>
            </>
          )}
        </div>
      </div>
      <div data-kit-surface="email" className="min-w-0">
        <Caption aside={row.email ? '600 frame' : undefined}>Email card</Caption>
        {row.email
          ? (
            <div className="overflow-hidden rounded-card border border-border lift-1">
              <KitOverviewFrame width={600} crop={300} title={`${row.label}: email, ${row.email.subject}`} srcDoc={row.email.html} />
              <p className="border-t border-border bg-surface px-3.5 py-2 text-body-sm text-muted">Subject: <span className="font-semibold text-text">{row.email.subject}</span></p>
            </div>
          )
          : <p className="rounded-card bg-surface-elevated px-4 py-3 text-body-sm text-muted">No email. This function lives on the website and the Space page only.</p>}
      </div>
    </>
  )
}

export function KitOverviewMatrix({ overview }: { overview: KitOverview }) {
  const firstDoor = overview.rows.find((r) => r.on && r.door)?.id
  const stacked = overview.rows.filter((r) => r.on).slice(0, 2)
  return (
    <div data-kit-overview={overview.kit.niche} data-register={overview.register}>
      <style media="not all" data-kit-overview-sheet="" dangerouslySetInnerHTML={{ __html: siteSkinCss('new-world') }} />
      <ul className="m-0 list-none p-0">
        {overview.rows.map((row) => (
          <li key={row.id} data-kit-row={row.id} data-on={row.on ? 'true' : 'false'} className="grid grid-cols-1 items-start gap-7 border-t border-border py-9 min-[1400px]:grid-cols-[230px_minmax(0,1fr)_290px]">
            <Why row={row} kit={overview.kit.label} />
            {row.on ? (
              <>
                <WebsiteBlock row={row} register={overview.register} width={1280} />
                <div className="grid min-w-0 grid-cols-1 gap-4 sm:max-[1399px]:grid-cols-3"><Surfaces row={row} overview={overview} sheet={row.id === firstDoor} /></div>
              </>
            ) : (
              <div data-kit-off="" className="flex flex-wrap items-center gap-3 rounded-card bg-surface-elevated px-5 py-4 text-body text-muted min-[1400px]:col-span-2">
                <Badge size="sm">Off in {overview.kit.label}</Badge>
                <span>{row.reason} No section, door, tab or email is drawn.</span>
              </div>
            )}
          </li>
        ))}
      </ul>

      {stacked.length > 0 && (
        <section data-kit-stacked="" aria-labelledby="kit-overview-stacked" className="grid grid-cols-1 items-start gap-x-10 gap-y-7 border-t border-border py-12 min-[1400px]:grid-cols-[230px_minmax(0,390px)_minmax(0,390px)]">
          <div>
            <h2 id="kit-overview-stacked" className="text-card-title font-semibold text-text">Stacked at 390</h2>
            <p className="mt-1.5 text-body text-muted">The first two rows on a phone. The matrix becomes one column: why, website block, door, tab, email.</p>
          </div>
          {stacked.map((row) => (
            <div key={row.id} data-kit-stacked-row={row.id} className="flex min-w-0 flex-col gap-4" style={{ maxWidth: PHONE }}>
              <Why row={row} kit={overview.kit.label} as="h3" />
              <WebsiteBlock row={row} register={overview.register} width={390} />
              <Surfaces row={row} overview={overview} sheet={false} />
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
