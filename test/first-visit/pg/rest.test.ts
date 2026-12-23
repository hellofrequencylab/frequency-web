import { describe, expect, it, vi } from 'vitest'
import type { Bridge } from './bridge'
import { createRestDouble, tableSql } from './rest'

// The SQL the API double writes, and what it refuses. The journey runs it against real Postgres.

const params = (q: string) => new URLSearchParams(q)

describe('tableSql', () => {
  it('reads with filters, an embed, order and limit', () => {
    const sql = tableSql('GET', 'events', params('select=id,host:profiles!host_id(display_name)&id=eq.x&status=in.(a,"b c")&ends_at=is.null&order=starts_at.desc&limit=2'), '', null)
    expect(sql).toContain(`"events"."id" = 'x'`)
    expect(sql).toContain(`"events"."status" in ('a', 'b c')`)
    expect(sql).toContain(`"events"."ends_at" is null`)
    expect(sql).toContain(`where "profiles".id = "events"."host_id"`)
    expect(sql).toContain('order by "events"."starts_at" desc limit 2')
  })

  it('quotes values and refuses identifiers it cannot trust', () => {
    expect(tableSql('GET', 'events', params("title=eq.it's"), '', null)).toContain(`'it''s'`)
    expect(() => tableSql('GET', 'events', params('select=id;drop'), '', null)).toThrow()
    expect(() => tableSql('GET', 'events"x', params(''), '', null)).toThrow()
    expect(() => tableSql('GET', 'events', params('limit=1;x'), '', null)).toThrow()
  })

  it('writes inserts, upserts and guarded updates', () => {
    const ignore = tableSql('POST', 'engagement_events', params('on_conflict=idempotency_key'), 'resolution=ignore-duplicates', [{ idempotency_key: 'k' }])
    expect(ignore).toMatch(/on conflict \("idempotency_key"\) do nothing$/)
    const patch = tableSql('PATCH', 'event_rsvps', params('id=eq.s&attended_at=is.null&select=id'), 'return=representation', { attended_at: 't' })
    expect(patch).toContain(`where "event_rsvps"."id" = 's' and "event_rsvps"."attended_at" is null returning`)
  })
})

describe('the API double', () => {
  const bridge = { request: vi.fn(), one: vi.fn(), sql: vi.fn() } as unknown as Bridge
  const rest = createRestDouble({ bridge, baseUrl: 'https://fixture.example.test', anonKey: 'a', serviceKey: 's', users: new Map() })

  it('never reaches another host', async () => {
    await expect(rest.fetch('https://api.resend.example/emails', { method: 'POST' })).rejects.toThrow(/only the local fixture/)
    expect(rest.refused).toEqual(['api.resend.example'])
  })

  it('refuses an unknown token and reports what it cannot do', async () => {
    expect((await rest.fetch('https://fixture.example.test/rest/v1/events', { headers: { apikey: 'nobody' } })).status).toBe(401)
    const reply = await rest.fetch('https://fixture.example.test/storage/v1/object/x', { headers: { apikey: 's' } })
    expect(reply.status).toBe(501)
    expect(rest.unsupported).toEqual(['GET /storage/v1/object/x: GET /storage/v1/object/x'])
    expect(bridge.request).not.toHaveBeenCalled()
  })
})
