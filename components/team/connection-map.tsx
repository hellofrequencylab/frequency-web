import type { ConnectionMap as Map } from '@/lib/team/dashboard'

// THE CONNECTION MAP (owner 2026-12-14: "better team matching connections"). Everyone on a ring, one line per
// charted pair (two people sit side by side as equals, with their match written on the line): thicker for a stronger work match, colored by band (natural fit green, good balance gold,
// growth pair clay). Geometry from lib/team/dashboard.ts; theme tokens only. The pair list beside it links.

const BAND_TOKEN = { 'natural fit': '--rank-jade', 'good balance': '--rank-gold', 'growth pair': '--rank-clay' } as const
const initials = (name: string) => name.slice(0, 2).toUpperCase()

export function ConnectionMap({ map }: { map: Map }) {
  const { size, height, side, nodes, edges } = map
  return (
    <svg viewBox={`0 0 ${size} ${height}`} className="h-auto w-full max-w-[28rem]" role="img" aria-label={`Work matches between ${nodes.length} teammates`}>
      <defs>
        {nodes.map((n, i) => (
          <clipPath key={n.id} id={`team-map-clip-${i}`}>
            <circle cx={n.x} cy={n.y} r={24} />
          </clipPath>
        ))}
      </defs>
      {edges.map((e) => (
        <line
          key={`${e.a}:${e.b}`}
          x1={e.x1}
          y1={e.y1}
          x2={e.x2}
          y2={e.y2}
          style={{ stroke: `var(${e.band ? BAND_TOKEN[e.band] : '--color-border-strong'})` }}
          strokeWidth={e.width}
          strokeLinecap="round"
          opacity={0.75}
        >
          <title>{`${e.aName} and ${e.bName}: ${Math.round(e.score * 100)} of 100${e.band ? `, ${e.band}` : ''}`}</title>
        </line>
      ))}
      {side &&
        edges.map((e) => (
          <text key={`${e.a}:${e.b}:score`} x={(e.x1 + e.x2) / 2} y={e.y1 - 14} textAnchor="middle" fontSize={map.text.name} fontWeight={700} style={{ fill: 'var(--color-text)' }}>
            {`${Math.round(e.score * 100)} of 100${e.band ? ` · ${e.band}` : ''}`}
          </text>
        ))}
      {nodes.map((n, i) => (
        <g key={n.id}>
          <circle cx={n.x} cy={n.y} r={28} style={{ fill: 'var(--color-surface)', stroke: 'var(--color-border-strong)' }} strokeWidth={1.5} />
          {n.avatarUrl ? (
            <image href={n.avatarUrl} x={n.x - 24} y={n.y - 24} width={48} height={48} preserveAspectRatio="xMidYMid slice" clipPath={`url(#team-map-clip-${i})`} />
          ) : (
            <>
              <circle cx={n.x} cy={n.y} r={24} style={{ fill: 'var(--color-primary-bg)' }} />
              <text x={n.x} y={n.y + 5} textAnchor="middle" fontSize={map.text.initials} fontWeight={700} style={{ fill: 'var(--color-primary-strong)' }}>
                {initials(n.name)}
              </text>
            </>
          )}
          <text x={n.labelX} y={n.labelY} textAnchor={n.anchor} fontSize={map.text.name} fontWeight={700} style={{ fill: 'var(--color-text)' }}>
            {n.name}
          </text>
        </g>
      ))}
    </svg>
  )
}
