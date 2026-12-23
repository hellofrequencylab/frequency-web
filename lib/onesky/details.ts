import { CENTER_GATES, CENTER_LABEL, GATE_CENTER, type HumanDesignChart } from '@/lib/astrology/human-design'
import type { WheelArt } from '@/lib/team/chart-art'
import type { OneskyReading } from './reading'

// Truncate at a minute so 29°59′ does not round into the following sign.
export function position(p: { sign: string; lon: number }) {
  const minutes = Math.floor((p.lon % 30) * 60 + 1e-9)
  return p.sign + ' ' + Math.floor(minutes / 60) + '°' + String(minutes % 60).padStart(2, '0') + '′'
}

// Without a birth time only the sign is given, and only when it holds for the whole day.
export function placement(r: Pick<OneskyReading, 'timed' | 'unsure'>, p: WheelArt['planets'][number]) {
  if (r.timed) return position(p) + (p.house ? ' · House ' + p.house : '')
  return r.unsure.includes(p.key) ? 'Near a sign boundary. A birth time is needed.' : p.sign
}

export function moonWithoutTime(r: Pick<OneskyReading, 'moon'>) {
  return r.moon ?? 'A birth time is needed to name the sign.'
}

export function yearLabel(y: { polarity: string; element: string; animal: string }) {
  return y.polarity + ' ' + y.element + ' ' + y.animal
}

export function aspectRows(wheel: WheelArt, selected = '', exact = true) {
  const names = new Map(wheel.planets.map(p => [p.key, p.name]))
  return wheel.aspects
    .filter(a => !selected || a.a === selected || a.b === selected)
    .map(a => ({
      key: a.a + '-' + a.b,
      pair: names.get(a.a) + ' · ' + names.get(a.b),
      aspect: exact ? a.kind + ' · ' + a.orb.toFixed(1) + '° orb' : a.kind,
    }))
}

export function channelRows(hd: HumanDesignChart) {
  return hd.channels.map(channel => {
    const gates = channel.split('-').map(Number)
    return {
      channel,
      centers: gates.map(g => CENTER_LABEL[GATE_CENTER[g]]).join(' ↔ '),
      activations: gates.map(gate => ({
        gate,
        sources: hd.activations.filter(a => a.gate === gate)
          .map(a => a.body + ' · ' + a.side + ' · line ' + a.line),
      })),
    }
  })
}

export function centerRows(hd: HumanDesignChart) {
  return Object.entries(CENTER_GATES).map(([id, gates]) => {
    const c = id as keyof typeof CENTER_GATES
    const active = gates.filter(g => hd.gates.includes(g))
    return {
      name: CENTER_LABEL[c], status: hd.definedCenters.includes(c) ? 'Defined' : active.length ? 'Undefined' : 'Open',
      gates: active.sort((a, b) => a - b),
    }
  })
}

// Export only what the person can already see. No raw date, birth location, clock time or account identifiers.
export function chartReport(r: OneskyReading) {
  const lines = ['# OneSky', '', r.approximate ? 'Approximate time. Angles and Human Design may change.'
    : r.timed ? 'Timed chart. Tropical zodiac and whole sign houses.'
      : 'Date only. Signs are named only when they hold for the whole day. Aspects are a guide.', '']
  if (r.wheel) {
    lines.push('## Astrology', '', ...r.wheel.planets.map(p => '- ' + p.name + ' · ' + placement(r, p)))
    if (!r.timed) lines.push('- Moon · ' + moonWithoutTime(r))
    for (const a of r.axes) lines.push('- ' + a.name + ' · ' + position(a))
    if (r.houses.length) lines.push('', '### Houses', '', ...r.houses.map(h => '- House ' + h.number + ' · ' + h.sign))
    const aspects = aspectRows(r.wheel, '', r.timed)
    if (aspects.length) lines.push('', '### Aspects', '', ...aspects.map(a => '- ' + a.pair + ' · ' + a.aspect))
  }
  if (r.hd) {
    const h = r.hd
    lines.push('', '## Human Design', '', '- Type · ' + h.type, '- Strategy · ' + h.strategy, '- Authority · ' + h.authority,
      '- Profile · ' + h.profile, '- Definition · ' + h.definition, '- Cross gates · ' + h.incarnationCross.join(', '),
      '', '### Centers', '', ...centerRows(h).map(c => '- ' + c.name + ' · ' + c.status + ' · ' + (c.gates.join(', ') || 'No active gates')),
      '', '### Channels', '', ...channelRows(h).map(c => '- ' + c.channel + ' · ' + c.centers),
      ...(h.channels.length ? [] : ['No complete channels.']),
      '', '### Gates and lines', '', ...h.activations.map(a => '- ' + a.body + ' · ' + a.side + ' · ' + a.gate + '.' + a.line))
  } else lines.push('', '## Human Design', '', 'A birth time and city are needed to calculate this chart.')
  const n = r.numbers
  lines.push('', '## Numerology', '', '- Life Path · ' + n.lifePath, '- Birthday · ' + n.birthday, '- Attitude · ' + n.attitude,
    '- Maturity · ' + n.maturity, ...n.pinnacles.map((p,i) => '- Stage ' + (i + 1) + ' · Pinnacle ' + p + ' · Challenge ' + n.challenges[i]))
  if (r.year) lines.push('', '## Chinese zodiac', '', [r.year.year, r.year.polarity, r.year.element, r.year.animal].join(' · '), 'The year begins at Li Chun.')
  else if (r.yearEither) lines.push('', '## Chinese zodiac', '', r.yearEither.map(yearLabel).join(' or '),
    'The solar year turns on this date. A birth time and city are needed to know which year applies.')
  if (r.recurring.length) lines.push('', '## Shared themes', '', ...r.recurring.map(row => '- ' + row.theme + ' · ' + row.sources.join(' + ')))
  return lines.join('\n') + '\n'
}
