'use client'

import { useState } from 'react'
import type { AspectKind, Element, WheelArt, WheelPlanet } from '@/lib/team/chart-art'

// THE BIRTH CHART WHEEL (owner 2026-12-14: "the most beautiful and interactive birth chart wheel", then "more
// readable" and "better connectors"). Draws the geometry from lib/team/chart-art.ts with theme tokens only.
// Only tight aspects show until a planet is tapped; then every aspect of that planet lights up and the line
// under the wheel says what it means at work.

const MIX = (token: string, pct: number) => `color-mix(in srgb, var(${token}) ${pct}%, var(--color-surface))`
const ELEMENT_TOKEN: Record<Element, string> = {
  fire: '--rank-clay',
  earth: '--rank-olive',
  air: '--rank-gold',
  water: '--rank-indigo',
}
const ASPECT_TOKEN: Record<AspectKind, string> = {
  conjunction: '--rank-gold-deep',
  trine: '--rank-jade',
  sextile: '--rank-jade',
  square: '--rank-clay',
  opposition: '--rank-clay',
}
const INK = 'var(--color-text)'
const MUTED = 'var(--color-text-muted)'
const LINE = 'var(--color-border)'

type Planet = WheelPlanet['key']
export function BirthWheel({ art, name, selection }: {
  art: WheelArt
  name: string
  selection?: { active: Planet | null; change: (key: Planet | null) => void }
}) {
  const [local, setLocal] = useState<Planet | null>(null)
  const picked = selection ? selection.active : local
  const setPicked = selection?.change ?? setLocal
  const { size, cx, rings } = art
  const active = art.planets.find((p) => p.key === picked) ?? null
  const shown = picked ? art.aspects.filter((a) => a.a === picked || a.b === picked) : art.aspects.filter((a) => a.tight)
  const lit = new Set(shown.flatMap((a) => [a.a, a.b]))
  const toggle = (key: Planet) => setPicked(picked === key ? null : key)

  return (
    <figure className="flex flex-col items-center gap-3">
      <svg
        viewBox={`0 0 ${size} ${size}`}
        className="h-auto w-full max-w-[34rem]"
        role="group"
        aria-label={`${name === 'You' ? 'Your' : name + "'s"} birth chart wheel. Select a planet to see its aspects.`}
      >
        <circle cx={cx} cy={cx} r={rings.outer + 4} style={{ fill: 'none', stroke: 'var(--color-border-strong)' }} strokeWidth={1.5} />
        {art.signs.map((s) => (
          <g key={s.name}>
            <path d={s.path} style={{ fill: MIX(ELEMENT_TOKEN[s.element], 16), stroke: 'var(--color-surface)' }} strokeWidth={2} />
            <text x={s.x} y={s.y + 7} textAnchor="middle" fontSize={art.text.sign} style={{ fill: `var(${ELEMENT_TOKEN[s.element]}-deep)` }}>
              <title>{s.name}</title>
              {s.glyph + '︎'}
            </text>
          </g>
        ))}
        <circle cx={cx} cy={cx} r={rings.signInner} style={{ fill: 'var(--color-canvas)', stroke: LINE }} />
        {art.ticks.map((t, i) => (
          <line key={i} x1={t[0]} y1={t[1]} x2={t[2]} y2={t[3]} style={{ stroke: LINE }} strokeWidth={1} />
        ))}
        {art.cusps.map((l, i) => (
          <line key={`cusp-${i}`} x1={l[0]} y1={l[1]} x2={l[2]} y2={l[3]} style={{ stroke: LINE }} strokeWidth={1} opacity={0.8} />
        ))}
        <circle cx={cx} cy={cx} r={rings.aspect} style={{ fill: 'var(--color-canvas)', stroke: LINE }} />
        {art.cusps.map((l, i) => {
          // The same house line, across the house band only (the aspect field inside stays clear).
          const k = rings.house / rings.aspect
          return <line key={`band-${i}`} x1={l[0]} y1={l[1]} x2={cx + (l[0] - cx) / k} y2={cx + (l[1] - cx) / k} style={{ stroke: LINE }} strokeWidth={1} />
        })}
        {art.houses.map((h) => (
          <text key={h.n} x={h.x} y={h.y + 4} textAnchor="middle" fontSize={art.text.house} fontWeight={700} style={{ fill: MUTED }}>
            {h.n}
          </text>
        ))}
        <circle cx={cx} cy={cx} r={rings.house} style={{ fill: 'var(--color-surface)', stroke: LINE }} />
        {shown.map((a) => (
          <line
            key={`${a.a}-${a.b}`}
            x1={a.x1}
            y1={a.y1}
            x2={a.x2}
            y2={a.y2}
            style={{ stroke: `var(${ASPECT_TOKEN[a.kind]})` }}
            strokeWidth={picked ? 2.2 : 1.6}
            strokeLinecap="round"
            strokeDasharray={a.kind === 'sextile' ? '5 4' : undefined}
            opacity={picked ? 0.9 : 0.55}
          />
        ))}
        {art.angles.map((a) => (
          <g key={a.key}>
            <line x1={a.line[0]} y1={a.line[1]} x2={a.line[2]} y2={a.line[3]} style={{ stroke: 'var(--color-primary-strong)' }} strokeWidth={a.label ? 2 : 1} opacity={a.label ? 1 : 0.5} />
            {a.label ? (
              <text x={a.x} y={a.y - 2} textAnchor="middle" fontSize={art.text.angle} fontWeight={700} style={{ fill: 'var(--color-primary-strong)' }}>
                {a.label}
                <tspan x={a.x} dy={13} fontSize={art.text.angleDetail} fontWeight={400}>
                  {a.detail}
                </tspan>
              </text>
            ) : null}
          </g>
        ))}
        {art.planets.map((p) => {
          const on = picked === p.key
          const faded = picked !== null && !on && !lit.has(p.key)
          return (
            <g
              key={p.key}
              role="button"
              tabIndex={0}
              aria-label={`${p.name} in ${p.sign}${p.house ? `, house ${p.house}` : ''}`}
              aria-pressed={on}
              onClick={() => toggle(p.key)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggle(p.key)
                }
              }}
              className="cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
              opacity={faded ? 0.35 : 1}
            >
              <line x1={p.tick[0]} y1={p.tick[1]} x2={p.tick[2]} y2={p.tick[3]} style={{ stroke: INK }} strokeWidth={2} />
              <line x1={p.leader[0]} y1={p.leader[1]} x2={p.leader[2]} y2={p.leader[3]} style={{ stroke: MUTED }} strokeWidth={0.8} opacity={0.5} />
              <circle cx={p.dotX} cy={p.dotY} r={2.6} style={{ fill: p.work ? INK : MUTED }} />
              <circle
                cx={p.x}
                cy={p.y}
                r={p.work ? 17 : 11}
                style={{ fill: on ? 'var(--color-primary-bg)' : 'var(--color-surface)', stroke: on ? 'var(--color-primary)' : p.work ? 'var(--color-border-strong)' : LINE }}
                strokeWidth={on ? 2.6 : p.work ? 1.8 : 1}
              />
              <text x={p.x} y={p.y + (p.work ? 6.5 : 4.5)} textAnchor="middle" fontSize={p.work ? art.text.glyph : art.text.glyphMinor} style={{ fill: p.work ? INK : MUTED }}>
                {p.glyph + '︎'}
              </text>
              <text
                x={p.degreeX}
                y={p.degreeY + 4}
                textAnchor="middle"
                fontSize={p.work ? art.text.degree : art.text.degreeMinor}
                fontWeight={p.work ? 700 : 500}
                style={{ fill: p.work ? INK : MUTED }}
              >
                {p.degree}°
              </text>
            </g>
          )
        })}
      </svg>
      <figcaption className="w-full max-w-[34rem] rounded-card border border-border bg-surface p-4 text-body-sm" aria-live="polite">
        {active ? (
          <>
            <p className="font-semibold text-text">
              {active.name} in {active.sign}
              {active.house ? `, house ${active.house}` : ''}
            </p>
            <p className="text-muted">{active.atWork}</p>
            {shown.length > 0 ? (
              <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-meta text-muted">
                {shown.map((a) => {
                  const other = art.planets.find((p) => p.key === (a.a === active.key ? a.b : a.a))
                  return (
                    <li key={`${a.a}-${a.b}`}>
                      {a.word} {other?.name}
                    </li>
                  )
                })}
              </ul>
            ) : null}
          </>
        ) : (
          <p className="text-muted">
            Select a planet to see its aspects and work themes. Green lines show flow, clay lines show tension and gold lines show conjunctions.
            {art.timed ? '' : ' No birth time yet, so Rising and the houses are left off.'}
          </p>
        )}
      </figcaption>
    </figure>
  )
}
