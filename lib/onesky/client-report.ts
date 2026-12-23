import { chartReport } from './details'
import type { OneskyReading } from './reading'

export const reportSystems = ['Astrology', 'Human Design', 'Numerology', 'Chinese zodiac'] as const
export type ReportSystem = typeof reportSystems[number]
export type ClientBirth = {
  permission: boolean
  date: string
  time: string
  precision: 'exact' | 'about' | 'unknown'
  place: { label: string; lat: number; lng: number; zone?: string } | null
}
export type ClientResult = { reading: OneskyReading } | { error: string }

export function validateSession(data: ClientBirth) {
  if (data?.permission !== true) return 'Confirm permission before preparing this report.'
  if (!['exact','about','unknown'].includes(data.precision)) return 'Select how precise the birth time is.'
  if (typeof data.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(data.date) || data.date < '1900-01-01' || data.date > '2025-12-31') return 'Enter a birth date from 1900 through 2025.'
  const day = new Date(data.date+'T00:00:00Z')
  if (!Number.isFinite(day.getTime()) || day.toISOString().slice(0,10) !== data.date) return 'Check the birth date.'
  if (data.precision !== 'unknown') {
    if (typeof data.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(data.time)) return 'Enter a local time or choose date only.'
    if (!data.place || typeof data.place.label !== 'string' || !data.place.label.trim() ||
      !Number.isFinite(data.place.lat) || !Number.isFinite(data.place.lng) ||
      Math.abs(data.place.lat)>90 || Math.abs(data.place.lng)>180) return 'Choose a birth city or use date only.'
  }
  return null
}

// The output is plain text. Recompute shared themes from the included sections only.
export function reportForPerson(reading: OneskyReading, chosen: ReportSystem[], label: string, notes: string, personal = false) {
  const available = reportSystems.filter(s => chosen.includes(s) && (s !== 'Human Design' || reading.hd))
  if (!available.length) return null
  const [intro, ...parts] = chartReport(reading).trim().split(/^## /m)
  const sections = available.map(title => {
    const content = parts.find(p => p.startsWith(title + '\n'))?.slice(title.length).trim() ?? ''
    const theme = reading.themes.find(t => t.system === title)
    const lines = content.split('\n').filter(Boolean)
    if (theme) lines.unshift(theme.factor + ' · ' + theme.themes.join(' · '))
    return { title, lines }
  })
  const shared = reading.recurring.map(row => ({
    theme: row.theme, sources: row.sources.filter(source => available.some(title => source === title)),
  })).filter(row => row.sources.length > 1)
  const heading = 'OneSky · ' + (label.trim() || (personal ? 'Personal reading' : 'Client reading'))
  const notesTitle = personal ? 'My notes' : 'Session notes'
  const timing = available.includes('Astrology') ? intro.split('\n').slice(1).join('\n').trim()
    : available.includes('Human Design') && reading.approximate ? 'Approximate birth time. Human Design may change.'
    : ''
  const themes = shared.map(row => row.theme + ' · ' + row.sources.join(' + '))
  const text = [heading, timing, 'Symbolic interpretations for reflection.',
    ...sections.map(s => s.title + '\n' + s.lines.join('\n').replaceAll('### ', '')),
    ...(themes.length ? ['Shared themes\n' + themes.join('\n')] : []),
    ...(notes.trim() ? [notesTitle + '\n' + notes.trim()] : [])].join('\n\n')
  return { heading, timing, sections, themes, notesTitle, notes: notes.trim(), text }
}
