'use client'

import { useState } from 'react'
import type { CenterId } from '@/lib/astrology/human-design'
import type { BodygraphArt, GateSide } from '@/lib/team/chart-art'

// THE HUMAN DESIGN BODYGRAPH (owner 2026-12-14: "wider / shorter to balance better", then rebuilt from scratch on
// pass 9 of the concept). Standard gate places on an even grid, plain center names, no body outline. Tap a
// center for what defined or open means at work. Geometry lives in lib/team/chart-art.ts; colors are tokens.

const INK = 'var(--color-text)'
const DESIGN = 'var(--rank-clay)'
const DEFINED = 'var(--rank-plum)'
const sideColor = (side: GateSide) => (side === 'design' ? DESIGN : INK)

export function Bodygraph({ art, name }: { art: BodygraphArt; name: string }) {
  const [picked, setPicked] = useState<CenterId | null>(null)
  const active = art.centers.find((c) => c.id === picked) ?? null
  const status = (c: BodygraphArt['centers'][number]) =>
    c.defined ? 'defined' : art.gates.some(g => g.center === c.id) ? 'undefined' : 'open'
  const toggle = (id: CenterId) => setPicked((k) => (k === id ? null : id))

  return (
    <figure className="flex flex-col items-center gap-3">
      <svg
        viewBox={`0 0 ${art.width} ${art.height}`}
        className="h-auto w-full max-w-[26rem]"
        role="group"
        aria-label={`${name === 'You' ? 'Your' : name + "'s"} Human Design bodygraph. Select a center to explore it.`}
      >
        {art.rails.map((r, i) => (
          <line key={i} x1={r[0]} y1={r[1]} x2={r[2]} y2={r[3]} style={{ stroke: 'var(--color-border)' }} strokeWidth={2.2} strokeLinecap="round" />
        ))}
        {art.strokes.map((s, i) =>
          s.side === 'both' ? (
            <g key={i}>
              <line x1={s.line[0]} y1={s.line[1]} x2={s.line[2]} y2={s.line[3]} style={{ stroke: DESIGN }} strokeWidth={s.width} strokeLinecap="round" />
              <line x1={s.line[0]} y1={s.line[1]} x2={s.line[2]} y2={s.line[3]} style={{ stroke: INK }} strokeWidth={s.width} strokeDasharray="5 5" />
            </g>
          ) : (
            <line key={i} x1={s.line[0]} y1={s.line[1]} x2={s.line[2]} y2={s.line[3]} style={{ stroke: sideColor(s.side) }} strokeWidth={s.width} strokeLinecap="round" />
          ),
        )}
        {art.centers.map((c) => {
          const on = picked === c.id
          return (
            <g
              key={c.id}
              role="button"
              tabIndex={0}
              aria-label={`${c.name}, ${status(c)}`}
              aria-pressed={on}
              onClick={() => toggle(c.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  toggle(c.id)
                }
              }}
              className="cursor-pointer focus-visible:outline-2 focus-visible:outline-primary"
            >
              <path
                d={c.path}
                style={{
                  fill: c.defined ? `color-mix(in srgb, ${DEFINED} 38%, var(--color-surface))` : 'var(--color-surface)',
                  stroke: on ? 'var(--color-primary)' : c.defined ? DEFINED : 'var(--color-border-strong)',
                }}
                strokeWidth={on ? 3 : 1.5}
              />
              <text
                x={c.label.x}
                y={c.label.y}
                textAnchor={c.label.anchor}
                fontSize={art.text.label}
                fontWeight={700}
                letterSpacing="0.08em"
                style={{ fill: c.defined ? 'var(--rank-plum-deep)' : 'var(--color-text-muted)' }}
              >
                {c.name.toUpperCase()}
              </text>
            </g>
          )
        })}
        {art.quiet.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={1.5} style={{ fill: 'var(--color-border-strong)' }} />
        ))}
        {art.gates.map((g) => (
          <g key={g.gate} pointerEvents="none">
            <circle cx={g.x} cy={g.y} r={4.2} style={{ fill: sideColor(g.side), stroke: 'var(--color-surface)' }} strokeWidth={1.5} />
            <text x={g.tx} y={g.ty + 3.2} textAnchor="middle" fontSize={art.text.gate} fontWeight={800} style={{ fill: INK }}>
              {g.gate}
            </text>
          </g>
        ))}
      </svg>
      <figcaption className="w-full max-w-[26rem] rounded-card border border-border bg-surface p-4 text-body-sm" aria-live="polite">
        {active ? (
          <>
            <p className="font-semibold text-text">
              {active.name}, {status(active)}
            </p>
            <p className="text-muted">{active.meaning}</p>
            <p className="mt-1 text-meta text-muted">Active gates · {art.gates.filter(g => g.center === active.id).map(g => g.gate).sort((a, b) => a - b).join(', ') || 'None'}</p>
          </>
        ) : (
          <p className="text-muted">
            A colored center has a complete channel. Clay marks show Design gates and ink marks show Personality gates. Select a center for its active gates and work themes.
          </p>
        )}
      </figcaption>
    </figure>
  )
}
