import { Fragment, type CSSProperties } from 'react'
import { Check, CircleDashed, X } from 'lucide-react'
import type { ConformanceCheck, ConformanceReport } from '@/lib/theme/new-world-conformance'

// NEW WORLD CONFORMANCE, THE ACCEPTANCE SCREEN (BLD-214D; the owner's Conformance drawing, BLD-214). The body of the staff
// page at /admin/appearance/conformance: the register under test, the summary headline and status pill, one bar segment per
// check, and the ten checks as a table with No., Check, Threshold, Measured and Result. Every value comes from
// newWorldConformanceReport (lib/theme/new-world-conformance.ts), measured from New World's code on this request. This is
// Frequency chrome and never wears the theme: only the failing pair's swatch is drawn in New World's own contract tokens.
// Server-safe: no hooks.

const TONE = {
  success: { text: 'text-success', dot: 'bg-success' },
  danger: { text: 'text-danger', dot: 'bg-danger' },
  info: { text: 'text-info', dot: 'bg-info' },
} as const
const RESULT: Record<ConformanceCheck['result'], { label: string; tone: keyof typeof TONE }> = {
  pass: { label: 'Pass', tone: 'success' },
  fail: { label: 'Fail', tone: 'danger' },
  skip: { label: 'Not checked', tone: 'info' },
}
const GRID = 'md:grid md:grid-cols-[44px_minmax(0,1.5fr)_minmax(0,1fr)_minmax(0,1.3fr)_132px] md:gap-4'
const PANEL = 'overflow-hidden rounded-card bg-surface shadow-[var(--fq-glass-panel-shadow)]'

function ResultMark({ result }: { result: ConformanceCheck['result'] }) {
  const r = RESULT[result], tone = TONE[r.tone]
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-body-sm font-semibold ${tone.text}`} data-result={result}>
      {result === 'skip'
        ? <CircleDashed aria-hidden className="size-5.5" strokeWidth={2} />
        : <span aria-hidden className={`grid size-5.5 place-items-center rounded-pill ${tone.dot} ${result === 'fail' ? 'text-on-danger' : 'text-on-success'}`}>
            {result === 'fail' ? <X className="size-3.25" strokeWidth={2.5} /> : <Check className="size-3.25" strokeWidth={2.5} />}
          </span>}
      {r.label}
    </span>
  )
}

function Row({ c }: { c: ConformanceCheck }) {
  const failed = c.result === 'fail'
  // The swatch wears the two New World contract tokens it names, set on the swatch alone (the theme fence).
  const swatch = c.specimen ? ({ [c.specimen.fgToken]: c.specimen.fg, [c.specimen.bgToken]: c.specimen.bg, color: `var(${c.specimen.fgToken})`, background: `var(${c.specimen.bgToken})` } as CSSProperties) : undefined
  return (
    <div role="row" data-check={c.id} className={`grid grid-cols-[36px_minmax(0,1fr)] gap-x-3 gap-y-3 border-t border-border px-4 py-4.5 sm:px-6 ${GRID} md:items-start ${failed ? 'bg-danger/5' : ''}`}>
      <span role="cell" className="font-mono text-body-sm tabular-nums text-muted">{c.no}</span>
      <span role="cell" className="min-w-0">
        <span className="t1 block">{c.name}</span>
        <span className="mt-0.5 block text-body-sm text-text">{c.method}</span>
      </span>
      <span role="cell" className="col-start-2 min-w-0 text-body-sm text-text md:col-start-auto">
        <span className="k mb-1 block md:hidden">Threshold</span>
        {c.threshold}
      </span>
      <span role="cell" className="col-start-2 min-w-0 md:col-start-auto">
        <span className="k mb-1 block md:hidden">Measured</span>
        <span className={`block text-body-sm font-semibold ${failed ? 'text-danger' : 'text-text'}`}>{c.measured}</span>
        {c.lines.map((line) => <span key={line} className="mt-1 block text-body-sm text-muted">{line}</span>)}
        {c.specimen && (
          <span className="mt-2.5 flex items-center gap-2.5 rounded-control border border-danger px-3 py-2.5" data-specimen={c.specimen.pair}>
            <span aria-hidden className="grid h-9 w-13 flex-none place-items-center rounded-control border border-border text-body-sm font-semibold" style={swatch}>Aa</span>
            <span className="min-w-0 text-body-sm text-text"><strong className="block font-semibold">{c.specimen.pair}</strong>{c.specimen.note}
              {c.specimen.also.length > 0 && <span className="mt-1 block text-muted">Also under 4.5:1: {c.specimen.also.map((a, i, all) => <Fragment key={a}><span className="sm:whitespace-nowrap">{a}{i < all.length - 1 ? ',' : '.'}</span>{' '}</Fragment>)}</span>}
            </span>
          </span>
        )}
      </span>
      <span role="cell" className="col-start-2 md:col-start-auto md:justify-self-end">
        <ResultMark result={c.result} />
      </span>
    </div>
  )
}

export function NewWorldConformanceReport({ report }: { report: ConformanceReport }) {
  const tone = TONE[report.tone]
  return (
    <div className="flex flex-col" data-conformance-register={report.register}>
      <span className="k">Theme checks · New World · {report.registerLabel} register</span>
      <div className="mt-3.5 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <h2 className="h1">{report.headline[0]} <em className="serif">{report.headline[1]}</em></h2>
        <p role="status" className={`m-0 inline-flex h-10 items-center gap-2.5 rounded-pill bg-surface px-4 text-body-sm font-semibold shadow-[var(--fq-glass-panel-shadow)] ${tone.text}`}>
          <span aria-hidden className={`size-2.5 rounded-pill ${tone.dot}`} />
          {report.status}
        </p>
      </div>
      <div aria-hidden className="mt-5.5 flex gap-1">
        {report.checks.map((c) => <span key={c.id} className={`h-1.5 flex-1 rounded-pill ${TONE[RESULT[c.result].tone].dot}`} />)}
      </div>
      <p className="mt-4.5 max-w-[70ch] text-body text-text">
        Ten checks run against New World&apos;s code each time this page loads: the theme contract, the five accents, the site sheets
        and the seven starter kits. Each row shows the threshold, the value measured here and the result. A check that needs a
        rendered site in a browser says Not checked, with the reason.{report.exception ? ` ${report.exception}` : ''}
      </p>
      <div role="table" aria-label={`Theme checks, ${report.registerLabel} register`} className={`mt-9 ${PANEL}`}>
        <div role="row" className={`hidden px-6 py-3.5 ${GRID}`}>
          {['No.', 'Check', 'Threshold', 'Measured', 'Result'].map((h) => <span key={h} role="columnheader" className={`k${h === 'Result' ? ' text-right' : ''}`}>{h}</span>)}
        </div>
        {report.checks.map((c) => <Row key={c.id} c={c} />)}
      </div>
      <p className="mx-1 mt-4.5 text-body-sm text-muted">
        Measured live from New World&apos;s code on this request, not a sample run. Contrast reads the theme contract
        (lib/sites/editor/theme-contract.json). This page is Frequency chrome and does not wear the theme.
      </p>
    </div>
  )
}
