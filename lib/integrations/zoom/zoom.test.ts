import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomBytes } from 'node:crypto'
import {
  cleanZoomJoinUrl,
  cleanZoomMeetingId,
  createZoomMeeting,
  deleteZoomMeeting,
  updateZoomMeeting,
  zoomMeetingBody,
} from './api'
import { openZoomTokens, sealZoomTokens } from './seal'
import { parseZoomTokenResponse, refreshZoomTokens, zoomAuthorizationUrl, zoomReady } from './oauth'
import { meetingHostCandidates, meetingTopic } from '@/lib/spaces/booking-meeting'

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({}) }))

function respond(status: number, body?: unknown) {
  return vi.fn(async () => new Response(body === undefined ? null : JSON.stringify(body), { status }))
}

describe('BOOK-024 Zoom meetings API', () => {
  it('only sends https zoom.us join links', () => {
    expect(cleanZoomJoinUrl('https://us05web.zoom.us/j/123?pwd=x')).toBe('https://us05web.zoom.us/j/123?pwd=x')
    expect(cleanZoomJoinUrl('https://zoom.us/j/1')).toBe('https://zoom.us/j/1')
    expect(cleanZoomJoinUrl('http://zoom.us/j/1')).toBeNull()
    expect(cleanZoomJoinUrl('https://zoom.us.evil.com/j/1')).toBeNull()
    expect(cleanZoomJoinUrl('https://evilzoom.us/j/1')).toBeNull()
  })

  it('reads a meeting id as digits only', () => {
    expect(cleanZoomMeetingId(85746065432)).toBe('85746065432')
    expect(cleanZoomMeetingId('85746065432')).toBe('85746065432')
    expect(cleanZoomMeetingId('../users')).toBeNull()
  })

  it('builds a scheduled meeting at the absolute instant, in UTC', () => {
    expect(zoomMeetingBody({ topic: 'Frequency walkthrough', startsAt: '2026-12-03T18:00:00.000Z', durationMinutes: 10 })).toEqual({
      topic: 'Frequency walkthrough',
      type: 2,
      start_time: '2026-12-03T18:00:00Z',
      timezone: 'UTC',
      duration: 10,
    })
  })

  it('creates a meeting and returns its id and join link', async () => {
    const request = respond(201, { id: 85746065432, join_url: 'https://us05web.zoom.us/j/85746065432?pwd=abc' })
    const res = await createZoomMeeting('tok', { topic: 'T', startsAt: '2026-12-03T18:00:00Z', durationMinutes: 10 }, request)
    expect(res).toEqual({ ok: true, meeting: { id: '85746065432', joinUrl: 'https://us05web.zoom.us/j/85746065432?pwd=abc' } })
    const [url, init] = request.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.zoom.us/v2/users/me/meetings')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer tok')
  })

  it('tells a refused token from a missing meeting', async () => {
    expect(await createZoomMeeting('tok', { topic: 'T', startsAt: '2026-12-03T18:00:00Z', durationMinutes: 10 }, respond(401))).toEqual({ ok: false, error: 'auth' })
    expect(await updateZoomMeeting('tok', '85746065432', { topic: 'T', startsAt: '2026-12-03T18:00:00Z', durationMinutes: 10 }, respond(404))).toEqual({ ok: false, error: 'gone' })
  })

  it('counts an already-deleted meeting as deleted', async () => {
    expect(await deleteZoomMeeting('tok', '85746065432', respond(404))).toEqual({ ok: true })
    expect(await deleteZoomMeeting('tok', '85746065432', respond(204))).toEqual({ ok: true })
    expect(await deleteZoomMeeting('tok', '85746065432', respond(500))).toEqual({ ok: false, error: 'failed' })
  })
})

describe('BOOK-024 Zoom OAuth', () => {
  beforeEach(() => {
    vi.stubEnv('CALENDAR_SYNC_ENCRYPTION_KEY', randomBytes(32).toString('base64'))
  })
  afterEach(() => vi.unstubAllEnvs())

  it('is off until the client id and secret are set', () => {
    vi.stubEnv('ZOOM_CLIENT_ID', '')
    vi.stubEnv('ZOOM_CLIENT_SECRET', '')
    expect(zoomReady()).toBe(false)
    expect(zoomAuthorizationUrl('s')).toBeNull()
    vi.stubEnv('ZOOM_CLIENT_ID', 'abc')
    vi.stubEnv('ZOOM_CLIENT_SECRET', 'def')
    expect(zoomReady()).toBe(true)
    const url = new URL(zoomAuthorizationUrl('state-1') as string)
    expect(url.origin + url.pathname).toBe('https://zoom.us/oauth/authorize')
    expect(url.searchParams.get('client_id')).toBe('abc')
    expect(url.searchParams.get('state')).toBe('state-1')
    expect(url.searchParams.get('redirect_uri')).toMatch(/\/api\/integrations\/zoom\/callback$/)
  })

  it('reads a token answer, and refuses a partial one', () => {
    const now = Date.parse('2026-12-02T00:00:00Z')
    expect(parseZoomTokenResponse({ access_token: 'a', refresh_token: 'r', expires_in: 3600 }, now)).toEqual({
      accessToken: 'a',
      refreshToken: 'r',
      expiresAt: '2026-12-02T01:00:00.000Z',
    })
    expect(parseZoomTokenResponse({ access_token: 'a', expires_in: 3600 }, now)).toBeNull()
  })

  it('keeps a fresh token without calling Zoom, and stores the rotated refresh token', async () => {
    vi.stubEnv('ZOOM_CLIENT_ID', 'abc')
    vi.stubEnv('ZOOM_CLIENT_SECRET', 'def')
    const now = Date.parse('2026-12-02T00:00:00Z')
    const fresh = { accessToken: 'a', refreshToken: 'r', expiresAt: '2026-12-02T00:30:00Z' }
    const idle = respond(200, {})
    expect(await refreshZoomTokens(fresh, idle, now)).toEqual({ kind: 'ok', tokens: fresh })
    expect(idle).not.toHaveBeenCalled()

    const stale = { ...fresh, expiresAt: '2026-12-02T00:00:30Z' }
    const rotate = respond(200, { access_token: 'a2', refresh_token: 'r2', expires_in: 3600 })
    const out = await refreshZoomTokens(stale, rotate, now)
    expect(out.kind === 'ok' && out.tokens.refreshToken).toBe('r2')
    const [, init] = rotate.mock.calls[0] as unknown as [string, RequestInit]
    expect((init.headers as Record<string, string>).authorization).toBe(`Basic ${Buffer.from('abc:def').toString('base64')}`)
    expect(await refreshZoomTokens(stale, respond(400), now)).toEqual({ kind: 'refused' })
    expect(await refreshZoomTokens(stale, respond(503), now)).toEqual({ kind: 'retry' })
  })

  it('seals tokens so they open only for the same person and connection', () => {
    const binding = { profileId: 'p1', connectionId: 'c1' }
    const sealed = sealZoomTokens(binding, { accessToken: 'a' })
    expect(sealed).toMatch(/^v1\./)
    expect(openZoomTokens(binding, sealed)).toEqual({ accessToken: 'a' })
    expect(openZoomTokens({ profileId: 'p2', connectionId: 'c1' }, sealed)).toBeNull()
    expect(openZoomTokens({ profileId: 'p1', connectionId: 'c2' }, sealed)).toBeNull()
  })
})

describe('BOOK-024 whose Zoom holds a booking', () => {
  it('tries the booking host, then the service hosts in order, then the owner, without repeats', () => {
    expect(meetingHostCandidates({ bookingHost: 'b', serviceHosts: ['a', 'b'], spaceOwner: 'o' })).toEqual(['b', 'a', 'o'])
    expect(meetingHostCandidates({ bookingHost: null, serviceHosts: [], spaceOwner: null })).toEqual([])
  })

  it('names the meeting by service and Space, never the booker', () => {
    expect(meetingTopic('Frequency walkthrough', 'Frequency')).toBe('Frequency walkthrough, Frequency')
    expect(meetingTopic(null, null)).toBe('Booking')
    expect(meetingTopic('Frequency', 'Frequency')).toBe('Frequency')
  })
})
