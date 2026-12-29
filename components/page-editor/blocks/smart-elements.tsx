import type { ComponentConfig, Fields } from '@/lib/page-editor/types'
import type { SpaceContentData } from '@/lib/spaces/content-data'
import {
  SMART_KIND_IDS, SMART_KINDS, smartData, smartDescribe, smartRows, smartType,
  type SmartData, type SmartKind,
} from '@/lib/infographics/smart'

// SMART ELEMENTS (ADR-1739 v2). The Frequency pack's data-bound pieces as website blocks: weeks in a row (arc and
// thread), seats by month (layered bars), and the Circles podium, orbit and weave. Each stores its binding and
// the owner's words; the numbers are read from the Space's own data at render (lib/infographics/smart.ts), so a
// figure can never show a made-up count. The DOM follows the design package (tokens/infographics.css:
// .ig-streak, .ig-chain, .ig-podium, .ig-orbit, .ig-weave, .ig-bars) inside the same accessible frame as the
// infographics: the drawing is aria-hidden, the text version and a "See the data" table carry every number.
// With nothing real to show the live page renders nothing; the editor canvas (no Space data) shows a note.

type Props = { title?: string; note?: string; puck?: { metadata?: Record<string, unknown> } }

const R = 128, CX = 160, CY = 168
const point = (i: number, n: number, r = R): [number, number] => { const a = Math.PI - (i / (n - 1)) * Math.PI; return [CX + r * Math.cos(a), CY - r * Math.sin(a)] }
const arc = (r: number, a0: number, a1: number) => `M${CX + r * Math.cos(a0)} ${CY - r * Math.sin(a0)} A${r} ${r} 0 0 1 ${CX + r * Math.cos(a1)} ${CY - r * Math.sin(a1)}`

function StreakArc({ data }: { data: Extract<SmartData, { binding: 'weeks' }> }) {
  const n = data.weeks.length
  const last = data.inARow - 1
  return (
    <div className="ig-streak">
      <svg viewBox="0 0 320 190">
        <path d={arc(R, Math.PI, 0)} className="base" />
        <path d={arc(R + 16, Math.PI, 0)} className="halo" />
        {last > 0 ? <path d={arc(R, Math.PI, Math.PI - (last / (n - 1)) * Math.PI)} className="lit" /> : null}
        {data.weeks.map((w, i) => {
          const [x, y] = point(i, n)
          const [lx, ly] = point(i, n, R - 30)
          return (
            <g key={i}>
              {i === 0 && w.on ? <><circle cx={x} cy={y} r={20} className="hl" /><circle cx={x} cy={y} r={13} className="nt" /></> : w.on ? <circle cx={x} cy={y} r={10} className="nd" /> : <circle cx={x} cy={y} r={7} className="nx" />}
              {i === 0 || i === n - 1 ? <text x={lx} y={ly + 4} className={i === 0 ? 'dl on' : 'dl'}>{w.label}</text> : null}
            </g>
          )
        })}
      </svg>
      <div className="ct"><b>{data.inARow}</b><em>{data.inARow === 1 ? 'week in a row' : 'weeks in a row'}</em></div>
    </div>
  )
}

const HEIGHTS = [0.55, 0.8, 0.65, 1, 0.75, 0.9, 0.7, 0.85]
function StreakThread({ data }: { data: Extract<SmartData, { binding: 'weeks' }> }) {
  const state = (i: number) => (i === 0 && data.weeks[0].on ? 'today' : data.weeks[i].on ? 'done' : 'next')
  return (
    <div className="ig-chain">
      <div className="tr">{data.weeks.map((_, i) => <span key={i} className={state(i)} style={{ ['--h' as string]: HEIGHTS[i % HEIGHTS.length] }}><i /></span>)}</div>
      <div className="dy">{data.weeks.map((w, i) => <em key={i} className={i === 0 ? 'today' : undefined}>{w.label}</em>)}</div>
    </div>
  )
}

function LayeredBars({ data }: { data: Extract<SmartData, { binding: 'months' }> }) {
  const max = Math.max(1, ...data.months.map((m) => m.going + m.open))
  return (
    <>
      <div className="ig-bars ig-layered" style={{ ['--h' as string]: '160px' }}>
        {data.months.map((m, i) => {
          const total = m.going + m.open
          return <i key={i} style={{ ['--v' as string]: Math.round((total / max) * 100), ['--g' as string]: total ? `${Math.round((m.going / total) * 100)}%` : '0%' }} title={`${m.going} going`}><b /></i>
        })}
      </div>
      <div className="ig-axis">{data.months.map((m, i) => <span key={i}>{m.label}</span>)}</div>
      <div className="ig-legend"><span style={{ ['--c' as string]: 'var(--ig-s1)' }}>Going</span><span style={{ ['--c' as string]: 'var(--ig-dash)' }}>Still open</span></div>
    </>
  )
}

const initial = (name: string) => name.trim().charAt(0).toUpperCase() || '·'
function Podium({ data }: { data: Extract<SmartData, { binding: 'circles' }> }) {
  const top = data.circles.slice(0, 3)
  const order = top.length === 3 ? [1, 0, 2] : top.map((_, i) => i)
  return (
    <div className="ig-podium">
      {order.map((i) => (
        <div key={i}>
          <span className="f">{initial(top[i].name)}<span className="r">{i + 1}</span></span>
          <b>{top[i].name}</b>
          <small>{top[i].memberCount} {top[i].memberCount === 1 ? 'person' : 'people'}</small>
        </div>
      ))}
    </div>
  )
}

function Orbit({ data }: { data: Extract<SmartData, { binding: 'circles' }> }) {
  const rings = [data.circles.filter((_, i) => i % 2 === 0), data.circles.filter((_, i) => i % 2 === 1)]
  return (
    <div className="ig-orbit">
      {rings.map((ring, r) => ring.length ? (
        <div key={r} className="o" style={{ ['--i' as string]: r ? '14%' : '0%', ['--t' as string]: r ? '90s' : '120s' }}>
          {ring.map((c, i) => <i key={c.name} style={{ ['--a' as string]: `${Math.round((360 / ring.length) * i + r * 30)}deg`, ['--d' as string]: `${10 + Math.round((c.memberCount / Math.max(1, data.circles[0].memberCount)) * 10)}px` }} />)}
        </div>
      ) : null)}
      <div className="core"><b>{data.total}</b><em>{data.total === 1 ? 'person in Circles' : 'people in Circles'}</em></div>
    </div>
  )
}

const SPOTS: [number, number][] = [[34, 46], [62, 40], [50, 70], [80, 64], [20, 72], [76, 22]]
function Weave({ data }: { data: Extract<SmartData, { binding: 'circles' }> }) {
  const shown = data.circles.slice(0, SPOTS.length)
  const most = Math.max(1, shown[0]?.memberCount ?? 1)
  return (
    <div className="ig-weave">
      {shown.map((c, i) => (
        <div key={c.name} className="c" style={{ ['--x' as string]: `${SPOTS[i][0]}%`, ['--y' as string]: `${SPOTS[i][1]}%`, ['--r' as string]: `${Math.round(22 + 26 * Math.sqrt(c.memberCount / most))}%`, ['--c' as string]: `var(--ig-s${(i % 5) + 1})` }}><span>{c.name}</span></div>
      ))}
    </div>
  )
}

function Drawing({ kind, data }: { kind: SmartKind; data: SmartData }) {
  if (data.binding === 'weeks') return kind === 'streakThread' ? <StreakThread data={data} /> : <StreakArc data={data} />
  if (data.binding === 'months') return <LayeredBars data={data} />
  return kind === 'podium' ? <Podium data={data} /> : kind === 'orbit' ? <Orbit data={data} /> : <Weave data={data} />
}

const EDITOR_NOTE: Record<SmartKind, string> = {
  streakArc: 'Fills from your calendar when the page is live: how many weeks in a row something is on.',
  streakThread: 'Fills from your calendar when the page is live: the next eight weeks.',
  layeredBars: 'Fills from your calendar when the page is live: seats taken and open each month.',
  podium: 'Fills from your Circles when the page is live: your three biggest.',
  orbit: 'Fills from your Circles when the page is live: everyone in them.',
  weave: 'Fills from your Circles when the page is live, each sized by its people.',
}

/** One smart element: the live figure, nothing on a live page with nothing real to show, a note in the editor. */
export function SmartFigure({ kind, title, note, space, now }: { kind: SmartKind; title: string; note: string; space: SpaceContentData | undefined; now: Date }) {
  if (!space) {
    return (
      <figure data-ig="smart" data-kind={kind} data-el-root="" className="ig-fig" role="figure" aria-label={title || undefined}>
        {title ? <div className="ig-fig-h" data-el="title"><h3>{title}</h3></div> : null}
        <p className="ig-fig-note" data-el="note">{EDITOR_NOTE[kind]}</p>
      </figure>
    )
  }
  const data = smartData(kind, space, now)
  if (data.empty) return null
  return (
    <figure data-ig="smart" data-kind={kind} data-el-root="" className="ig-fig" role="figure" aria-label={title || undefined}>
      {title ? <div className="ig-fig-h" data-el="title"><h3>{title}</h3></div> : null}
      <div className="ig-fig-v" data-el="items" aria-hidden="true"><Drawing kind={kind} data={data} /></div>
      {note ? <p className="ig-fig-note" data-el="note">{note}</p> : null}
      <div className="ig-fig-f" data-el="source"><span className="ig-src">Source: your Space, updated as it changes</span></div>
      <div className="ig-fig-a" data-el="describe">
        <p className="ig-sr">{smartDescribe(kind, data, title)}</p>
        <details className="ig-data">
          <summary>See the data</summary>
          <table><tbody>{smartRows(data).map(([a, b], n) => <tr key={n}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
        </details>
      </div>
    </figure>
  )
}

const FIELDS: Fields = {
  title: { type: 'text', label: 'Title' },
  note: { type: 'textarea', label: 'A line under it (optional)' },
}
const TITLES: Record<SmartKind, string> = {
  streakArc: 'Something on every week',
  streakThread: 'The next eight weeks',
  layeredBars: 'Seats by month',
  podium: 'Our biggest Circles',
  orbit: 'The people in our Circles',
  weave: 'How our Circles fit together',
}

/** The render reads the clock for "this week" and "this month"; kept out of the component body (react purity). */
const clock = () => new Date()

function block(kind: SmartKind): ComponentConfig {
  return {
    label: `Live infographic: ${SMART_KINDS[kind].label}`,
    fields: FIELDS,
    defaultProps: { title: TITLES[kind], note: '' },
    render: ({ title, note, puck }: Props) => (
      <section data-infographic className="ig-section">
        <div className="ig-inner">
          <SmartFigure kind={kind} title={typeof title === 'string' ? title : ''} note={typeof note === 'string' ? note : ''} space={puck?.metadata?.space as SpaceContentData | undefined} now={clock()} />
        </div>
      </section>
    ),
  }
}

/** The six smart elements, registered on the page-editor config under the website-only `smart` category. */
export const smartComponents: Record<string, ComponentConfig> = Object.fromEntries(SMART_KIND_IDS.map((k) => [smartType(k), block(k)]))
export const SMART_BLOCK_TYPES = SMART_KIND_IDS.map(smartType)
