'use server'

import { reportGate } from '@/lib/onesky/report-gate'
import { buildBirthRecord } from '@/lib/astrology/birth-input'
import { parseBirthSky } from '@/lib/astrology/sky-data'
import { oneskyReading } from '@/lib/onesky/reading'
import { validateSession, type ClientBirth, type ClientResult } from '@/lib/onesky/client-report'

// The label and notes stay in the browser. This action neither reads another
// person's profile nor saves the calculation to the operator's account.
// authz-ok: gated by reportGate (lib/onesky/report-gate.ts) on its first line: the signed-in caller
// must pass reportSpace (lib/onesky/report-access.ts) for this Space, and the Space must hold the
// client reports add-on, both read fresh on every call. No admin client is used here.
export async function prepareReport(slug: string, input: ClientBirth): Promise<ClientResult> {
  if ((await reportGate(slug)).status !== 'open') return { error: 'This Space cannot prepare reports.' }
  const invalid = validateSession(input)
  if (invalid) return { error: invalid }
  // An unexpected failure in the calculation is answered here and never thrown: a thrown error goes to
  // the request error recorder, and its message could quote the birth details.
  try {
    const timed = input.precision !== 'unknown'
    const data = buildBirthRecord({
      date: input.date,
      time: timed ? input.time : null,
      timeConfidence: input.precision === 'about' ? 'about' : 'exact',
      place: timed && input.place ? { label: input.place.label, lat: input.place.lat, lng: input.place.lng } : null,
    })
    if ('error' in data) return { error: data.error }
    const sky = parseBirthSky(data.record.birth_sky)
    if (!sky || (timed && !sky.angles)) return { error: 'Check the birth city and time, or choose date only.' }
    const reading = oneskyReading(input.date, sky, input.precision === 'about')
    return reading ? { reading } : { error: 'Check the birth date.' }
  } catch {
    return { error: 'Could not prepare this reading. Check the details and try again.' }
  }
}

// Asked again while a report is on screen. When the role or the add-on has ended, the browser clears
// the session.
// authz-ok: this is the gate itself. It answers only whether reportGate passes for the signed-in
// caller, and returns one boolean about the caller's own access.
export async function checkReportAccess(slug: string): Promise<boolean> {
  return (await reportGate(slug)).status === 'open'
}
