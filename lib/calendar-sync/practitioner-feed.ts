import ICAL from 'ical.js'

export type Provider = 'google' | 'apple' | 'outlook'
export type Busy = { a: string; b: string }

// Only provider-owned export paths. Never fetch redirects, credentials or
// custom hosts. Never log addresses, event titles, locations or invitees.
export function exportUrl(provider: Provider, input: string): string {
  const url = new URL(input.trim().replace(/^webcal:/i, 'https:'))
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash || url.search ||
      !url.pathname.startsWith('/') || /%2f|%5c/i.test(url.pathname)) throw Error('Invalid calendar')
  const ok = provider === 'apple'
    ? /^(?:p\d{1,3}-)?caldav\.icloud\.com$/.test(url.hostname) && /^\/published\/2\/[\w-]+$/.test(url.pathname)
    : provider === 'google'
    ? url.hostname === 'calendar.google.com' && /^\/calendar\/ical\/[^/]+\/(?:private-[\w-]+|public)\/basic\.ics$/.test(url.pathname)
    : ['outlook.office365.com','outlook.live.com','outlook.office.com'].includes(url.hostname) &&
       /^\/owa\/calendar\/[^/]+\/[^/]+\/calendar\.ics$/i.test(url.pathname)
  if (!ok) throw Error('Unsupported calendar address')
  return url.toString()
}

type ITime = InstanceType<typeof ICAL.Time>
function instant(t: ITime, zone: string): number {
  if (!t.isDate && t.zone.tzid !== 'floating') return t.toJSDate().getTime()
  // All-day dates and floating values follow the local calendar day, including DST.
  const target = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second)
  let ms = target
  const fmt = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, year:'numeric',month:'2-digit',day:'2-digit',
    hourCycle:'h23', hour:'2-digit',minute:'2-digit',second:'2-digit' })
  for (let n=0; n<4; n++) {
    const wall = Date.parse(fmt.format(ms).replace(' ', 'T') + 'Z')
    if (wall === target) return ms
    ms += target - wall
  }
  throw Error('Invalid calendar time')
}

export function readBusy(ics: string, now: number, zone: string): Busy[] {
  if (ics.length > 2_000_000 || !/^BEGIN:VCALENDAR\s/i.test(ics.trim()) || !/END:VCALENDAR$/i.test(ics.trim())) {
    throw Error('Incomplete calendar')
  }
  const parsed = ICAL.parse(ics)
  if (!Array.isArray(parsed) || parsed[0] !== 'vcalendar') throw Error('Invalid calendar')
  const root = new ICAL.Component(parsed)
  if (root.getAllSubcomponents('vfreebusy').length) throw Error('Expected a calendar export')
  if (root.getAllSubcomponents('vevent').length > 5000) throw Error('Too many calendar entries')
  const events: InstanceType<typeof ICAL.Event>[] = root.getAllSubcomponents('vevent')
    .map((c: InstanceType<typeof ICAL.Component>) => new ICAL.Event(c, { exceptions: [] }))
  const overrides = events.filter(e => e.isRecurrenceException())
  const masters = events.filter(e => !e.isRecurrenceException())
  const end = now + 370 * 86400000
  const spans: [number, number][] = []
  let count = 0
  for (const event of masters) {
    if (!event.uid || !event.startDate) throw Error('Invalid calendar entry')
    const local = String(root.getFirstPropertyValue('x-wr-timezone') || zone)
    const prop = event.component.getFirstProperty('dtstart')
    const tz = prop?.getParameter('tzid')
    if (tz && event.startDate.zone.tzid === 'floating' && typeof tz !== 'string') throw Error('Unknown time zone')
    const fallback = typeof tz === 'string' && event.startDate.zone.tzid === 'floating' ? tz : local
    for (const exception of overrides) if (exception.uid === event.uid) event.relateException(exception)
    const iterator = event.iterator()
    for (let date = iterator.next(); date; date = iterator.next()) {
      if (++count > 40000) throw Error('Calendar too large')
      if (instant(date, fallback) > end) break
      const hit = event.getOccurrenceDetails(date)
      const c = hit.item.component
      if (String(c.getFirstPropertyValue('status')).toUpperCase() === 'CANCELLED' ||
          String(c.getFirstPropertyValue('transp')).toUpperCase() === 'TRANSPARENT' ||
          String(c.getFirstPropertyValue('x-microsoft-cdo-busystatus')).toUpperCase() === 'FREE') continue
      const a = instant(hit.startDate, fallback), b = instant(hit.endDate, fallback)
      if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) throw Error('Invalid event duration')
      if (a < end && b > now && a < b) spans.push([a,b])
    }
  }
  if (overrides.some(e => !masters.some(m => m.uid === e.uid))) throw Error('Missing recurring event')
  const merged: [number, number][] = []
  for (const pair of spans.sort((a,b) => a[0]-b[0])) {
    const previous = merged[merged.length-1]
    if (previous && previous[1]>=pair[0]) previous[1]=Math.max(previous[1],pair[1])
    else merged.push(pair)
  }
  return merged.map(([a,b]) => ({ a: new Date(a).toISOString(), b: new Date(b).toISOString() }))
}

export async function pullCalendar(provider: Provider, address: string, zone: string, request = fetch) {
  const response = await request(exportUrl(provider, address), {
    signal: AbortSignal.timeout(8000), redirect:'error', cache:'no-store', credentials:'omit',
    headers:{ Accept:'text/calendar' },
  })
  if (!response.ok || !response.body) throw Error('Calendar unavailable')
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let text = '', size = 0
  while (true) {
    const { value,done } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size>2_000_000) { await reader.cancel(); throw Error('Calendar too large') }
    text += decoder.decode(value, { stream:true })
  }
  return readBusy(text+decoder.decode(),Date.now(),zone)
}
