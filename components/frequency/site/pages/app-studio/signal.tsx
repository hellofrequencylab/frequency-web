export function Signal() {
  return (
    <svg viewBox="0 0 520 180" className="al-signal" fill="none" aria-hidden="true">
      <defs>
        <linearGradient id="apps-sweep" x1="0" y1="0" x2="1" y2=".1">
          <stop stopColor="var(--aqua)" stopOpacity="0" />
          <stop offset=".28" stopColor="var(--aqua)" />
          <stop offset=".54" stopColor="var(--wing-lift)" />
          <stop offset=".79" stopColor="var(--al-rose)" />
          <stop offset="1" stopColor="var(--sun)" stopOpacity=".18" />
        </linearGradient>
      </defs>
      <g stroke="url(#apps-sweep)" strokeWidth="1.1">
        {Array.from({ length: 33 }, (_, i) => (
          <path
            key={i}
            opacity={0.24 + i / 56}
            d={[
              'M0 103 Q88',
              18 + i * 4,
              '165 91 C245',
              210 - i * 7,
              252,
              -95 + i * 9,
              '350 83 S450',
              165 - i * 5,
              '521 70',
            ].join(' ')}
          />
        ))}
      </g>
      {[
        [110, 68],
        [178, 106],
        [276, 42],
        [367, 97],
        [460, 113],
      ].map(([x, y], i) => (
        <g
          transform={'translate(' + x + ' ' + y + ')'}
          key={i}
          fill={i < 2 ? 'var(--aqua)' : i === 2 ? 'var(--wing-lift)' : 'var(--al-rose)'}
        >
          <circle r="11" opacity=".08" />
          <circle r="6" opacity=".2" />
          <circle r="3" />
        </g>
      ))}
    </svg>
  )
}
