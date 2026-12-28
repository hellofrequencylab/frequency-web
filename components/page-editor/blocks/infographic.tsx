import type { ComponentConfig, Fields } from '@/lib/page-editor/types'
import { FqIcon, type FqIconName } from '@/components/frequency/icon'
import {
  INFOGRAPHIC_KINDS,
  INFOGRAPHIC_KIND_META,
  INFOGRAPHIC_STARTERS,
  dataRows,
  describeFor,
  envelopeFromProps,
  formatNumber,
  infographicType,
  missingNumbers,
  shares,
  type Infographic,
  type InfographicKind,
} from '@/lib/infographics/envelope'

// THE INFOGRAPHIC BLOCKS (ADR-1739, L3 of the Theme Element Library). One block per kind (InfographicStats,
// InfographicSteps, ...), so the editor shows only the fields that kind uses, all drawn by one server renderer from
// the shared envelope (lib/infographics/envelope.ts). No client JS: plain HTML from props, the design package's DOM
// and `.ig-*` class names (assets/infographics/ig-kinds.js), so its stylesheet ports as written
// (components/sites/infographics-css.ts carries it, reading only token roles).
//
// Accessible by construction (rule 6): the drawing is aria-hidden, `describe` (or the data said plainly) is the
// screen-reader text, and "See the data" opens a table built from the same items. Truthful by construction (rule 5):
// an empty number draws the dashed "needs a number" pill and the footer says Publish is blocked; a missing source says
// "needs a source". Two changes from the package: its review label (`kind · variant`) is not drawn on a live page, and
// the screen-reader line and data table share one wrapper, so each named part can move on the section grid (ADR-1998).

type Props = Record<string, unknown>

const NEED = <span className="ig-need">needs a number</span>
const ICON_NAME = /^[a-z0-9-]{1,24}$/

function Icon({ name, fallback }: { name: string; fallback: string }) {
  return <FqIcon name={(ICON_NAME.test(name) ? name : fallback) as FqIconName} />
}

function Num({ value, unit }: { value: number | null; unit?: string }) {
  if (value === null) return NEED
  return <>{formatNumber(value)}{unit ? <small>{unit}</small> : null}</>
}

const pct = (v: number) => Math.round(Math.min(100, Math.max(0, v)))

/** The drawing for one envelope, kind by kind, in the package's markup. */
function Visual({ env }: { env: Infographic }) {
  switch (env.kind) {
    case 'stats':
      return (
        <div className={`ig-k-stats v-${env.variant}`}>
          {env.items.map((i, n) => (
            <div key={n} className={env.variant === 'cards' ? 'ig-card' : 'ig-stat'}>
              <span className="ig-n"><Num value={i.value} unit={i.unit} /></span>
              <span className="ig-l">{i.label}</span>
            </div>
          ))}
        </div>
      )
    case 'iconList':
      return (
        <div className="ig-k-list">
          {env.items.map((i, n) => (
            <div key={n}><span className="ic"><Icon name={i.icon} fallback="circle" /></span><span><b>{i.title}</b><em>{i.line}</em></span></div>
          ))}
        </div>
      )
    case 'steps': {
      const done = env.done ?? env.items.length
      return (
        <div className="ig-path" style={{ ['--n' as string]: env.items.length }}>
          {env.items.map((i, n) => (
            <div key={n} className={n < done ? 'on' : undefined}><h4>{i.title}</h4><p>{i.line}</p></div>
          ))}
        </div>
      )
    }
    case 'timeline':
      return (
        <div className="ig-k-time">
          {env.items.map((i, n) => (
            <div key={n}><time>{i.date}</time><span className="dt" /><span><b>{i.title}</b><em>{i.line}</em></span></div>
          ))}
        </div>
      )
    case 'comparison': {
      const hi = (n: number) => (n === env.highlight ? 'hi' : undefined)
      return (
        <table className="ig-k-cmp">
          <thead><tr><th />{env.columns.map((c, n) => <th key={n} className={hi(n)}>{c}</th>)}</tr></thead>
          <tbody>
            {env.items.map((r, row) => (
              <tr key={row}>
                <th>{r.label}</th>
                {r.values.map((v, n) => <td key={n} className={hi(n)}>{v === true ? <span className="ck" /> : v === false ? <span className="no" /> : v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      )
    }
    case 'bar': {
      const max = Math.max(0, ...env.items.map((i) => i.value ?? 0)) || 1
      return (
        <div className="ig-k-bar">
          <div className="ig-bars" style={{ ['--h' as string]: `${env.height}px` }}>
            {env.items.map((i, n) =>
              i.value === null
                ? <i key={n} className="need" style={{ ['--v' as string]: 30 }} />
                : <i key={n} className={n === env.highlight ? 'hi' : undefined} style={{ ['--v' as string]: pct((i.value / max) * 100) }} title={`${i.label}: ${formatNumber(i.value)}`} />,
            )}
          </div>
          <div className="ig-axis">{env.items.map((i, n) => <span key={n}>{i.label}</span>)}</div>
        </div>
      )
    }
    case 'donut': {
      const s = shares(env.items.map((i) => i.value))
      const ends = s.map((_, n) => s.slice(0, n + 1).reduce<number>((a, v) => a + (v ?? 0), 0))
      const at = ends.at(-1) ?? 0
      const stops = ends.map((end, n) => `var(--ig-s${(n % 5) + 1}) ${n ? ends[n - 1] : 0}% ${Math.min(100, end)}%`)
      const lead = env.items[0]
      return (
        <div className="ig-k-donut">
          <div className="ring" style={{ background: `conic-gradient(from -90deg,${stops.join(',')}${at < 100 ? `,var(--ig-track) ${at}% 100%` : ''})` }}>
            <span><b>{lead ? (s[0] === null ? '?' : `${s[0]}%`) : ''}</b><em>{lead?.label}</em></span>
          </div>
          <div className="ig-legend v-column">
            {env.items.map((i, n) => <span key={n} style={{ ['--c' as string]: `var(--ig-s${(n % 5) + 1})` }}>{i.label} · {s[n] === null ? '?' : `${s[n]}%`}</span>)}
          </div>
        </div>
      )
    }
    case 'meter':
      return (
        <div className="ig-k-meter">
          {env.items.map((i, n) => {
            const v = i.current === null || !i.goal ? 0 : pct((i.current / i.goal) * 100)
            return (
              <div key={n}>
                <div className="row">
                  <span className="ig-l">{i.label}</span>
                  <span className="ig-n ig-n-row">
                    {i.current === null || i.goal === null ? NEED : <>{formatNumber(i.current)}<small>of {formatNumber(i.goal)}{i.unit ? ` ${i.unit}` : ''}</small></>}
                  </span>
                </div>
                <div className="ig-meter thick" style={{ ['--v' as string]: v }} />
              </div>
            )
          })}
        </div>
      )
    case 'pictogram':
      return (
        <div className="ig-k-pic">
          {env.items.map((i, n) => {
            const of = Math.min(40, Math.max(1, Math.round(i.of ?? 10)))
            const count = i.count === null ? 0 : Math.round(i.count)
            return (
              <div key={n}>
                <div className="row2">{Array.from({ length: of }, (_, k) => <span key={k} className={k < count ? 'on' : undefined}><Icon name={i.icon} fallback="user" /></span>)}</div>
                <span className="ig-n ig-n-pic">{i.count === null ? NEED : <>{formatNumber(i.count)}<small>in {of}</small></>}</span>
                <span className="ig-l">{i.label}</span>
              </div>
            )
          })}
        </div>
      )
    case 'quote': {
      const q = env.items[0]
      return <blockquote className="ig-k-quote"><p>{q?.text}</p><cite>{q?.who}{q?.role ? ` · ${q.role}` : ''}</cite></blockquote>
    }
  }
}

/** One infographic figure, the package's DOM for the same envelope. Exported for the tests and later previews. */
export function InfographicFigure({ env }: { env: Infographic }) {
  const blocked = missingNumbers(env) > 0
  return (
    <figure data-ig="infographic" data-kind={env.kind} data-el-root="" className="ig-fig" role="figure" aria-label={env.title || undefined}>
      {env.title ? <div className="ig-fig-h" data-el="title"><h3>{env.title}</h3></div> : null}
      <div className="ig-fig-v" data-el="items" aria-hidden="true"><Visual env={env} /></div>
      {env.note ? <p className="ig-fig-note" data-el="note">{env.note}</p> : null}
      <div className="ig-fig-f" data-el="source">
        <span className="ig-src">{env.source ? `Source: ${env.source}` : <span className="ig-need">needs a source</span>}</span>
        {blocked ? <span className="ig-need">Publish blocked: fill every number</span> : null}
      </div>
      <div className="ig-fig-a" data-el="describe">
        <p className="ig-sr">{describeFor(env)}</p>
        <details className="ig-data">
          <summary>See the data</summary>
          <table><tbody>{dataRows(env).map(([a, b], n) => <tr key={n}><td>{a}</td><td>{b}</td></tr>)}</tbody></table>
        </details>
      </div>
    </figure>
  )
}

// ── The editor's fields, per kind ───────────────────────────────────────────────────────────────

const text = (label: string): Fields[string] => ({ type: 'text', label })
const area = (label: string): Fields[string] => ({ type: 'textarea', label })
const NUMBER = 'Leave empty until you have the real number.'

const ITEM_FIELDS: Readonly<Record<InfographicKind, Fields>> = {
  stats: { value: text(`Number (${NUMBER})`), unit: text('Unit, like % or hours (optional)'), label: text('What it counts') },
  steps: { title: text('Step'), line: text('Line under it') },
  timeline: { date: text('Date or time'), title: text('What happens'), line: text('Who or where (optional)') },
  comparison: { label: text('Row'), values: area('One cell per line, in column order. Type yes or no for a mark.') },
  meter: { label: text('What it measures'), current: text(`So far (${NUMBER})`), goal: text('Goal'), unit: text('Unit, like dollars (optional)') },
  bar: { label: text('Bar label'), value: text(`Number (${NUMBER})`) },
  donut: { label: text('Slice'), value: text(`Number (${NUMBER})`) },
  iconList: { icon: text('Icon name from the icon set, like tip, space or host'), title: text('Title'), line: text('Line under it') },
  pictogram: { count: text(`How many (${NUMBER})`), of: text('Out of, like 10'), icon: text('Icon name, like user'), label: text('What it means') },
  quote: { text: area('The quote'), who: text('Who said it'), role: text('Who they are (optional)') },
}

const KIND_FIELDS: Readonly<Partial<Record<InfographicKind, Fields>>> = {
  steps: { done: text('Steps done so far, counted from 1 (empty means all)') },
  comparison: { columns: area('Columns, one per line'), highlight: text('Column to highlight, counted from 1 (optional)') },
  bar: { highlight: text('Bar to highlight, counted from 1 (optional)') },
}

const VARIANT_LABELS: Readonly<Record<string, string>> = { 'grid-4': 'Four across', 'grid-2': 'Two across', cards: 'Cards' }

function fieldsFor(kind: InfographicKind): Fields {
  const meta = INFOGRAPHIC_KIND_META[kind]
  return {
    title: text('Heading'),
    ...(meta.variants.length > 1 ? { variant: { type: 'select', label: 'Layout', options: meta.variants.map((v) => ({ label: VARIANT_LABELS[v] ?? v, value: v })) } } : {}),
    items: { type: 'array', label: meta.label, max: meta.max, arrayFields: ITEM_FIELDS[kind], getItemSummary: (item: Props) => String(item.label || item.title || item.date || item.text || meta.label) },
    ...KIND_FIELDS[kind],
    source: text('Source, where the numbers come from'),
    describe: area('Describe it for screen readers (optional; the data is read out when empty)'),
    note: text('Small note under it (optional)'),
  } as Fields
}

function block(kind: InfographicKind): ComponentConfig {
  return {
    label: `Infographic: ${INFOGRAPHIC_KIND_META[kind].label}`,
    fields: fieldsFor(kind),
    defaultProps: { ...INFOGRAPHIC_STARTERS[kind], source: '', describe: '', note: '' },
    render: (props: Props) => (
      <section data-infographic={kind} className="ig-section">
        <div className="ig-inner"><InfographicFigure env={envelopeFromProps(kind, props)} /></div>
      </section>
    ),
  }
}

export const infographicComponents: Record<string, ComponentConfig> = Object.fromEntries(INFOGRAPHIC_KINDS.map((k) => [infographicType(k), block(k)]))

/** The palette's Infographics category, in the ADR's build order. */
export const INFOGRAPHIC_BLOCK_TYPES = INFOGRAPHIC_KINDS.map(infographicType)
