import crypto from 'node:crypto'
import { describe, expect, it } from 'vitest'
import { alertCopy, verifyAikidoSignature, isFresh, shouldAlert } from './aikido-alert'

const SECRET = 'test-secret'
const sign = (body: string) => crypto.createHmac('sha256', SECRET).update(body).digest('hex')

describe('Aikido webhook signature (SEC-063)', () => {
  const body = '{"event_type":"issue.open.created","payload":{"severity":"high"}}'
  it('accepts the raw body and the re-serialised body Aikido documents', () => {
    expect(verifyAikidoSignature(SECRET, body, sign(body))).toBe(true)
    const spaced = '{ "event_type": "issue.open.created", "payload": { "severity": "high" } }'
    expect(verifyAikidoSignature(SECRET, spaced, sign(JSON.stringify(JSON.parse(spaced))))).toBe(true)
  })
  it('refuses a missing secret, a missing or wrong signature, and a tampered body', () => {
    expect(verifyAikidoSignature(undefined, body, sign(body))).toBe(false)
    expect(verifyAikidoSignature(SECRET, body, null)).toBe(false)
    expect(verifyAikidoSignature(SECRET, body, 'a'.repeat(64))).toBe(false)
    expect(verifyAikidoSignature(SECRET, body.replace('high', 'low'), sign(body))).toBe(false)
  })
})

describe('Aikido webhook replay window', () => {
  const now = Date.parse('2026-12-28T16:00:00Z')
  it('takes seconds, milliseconds or ISO, and refuses old or missing times', () => {
    expect(isFresh({ dispatched_at: now / 1000 - 10 }, now)).toBe(true)
    expect(isFresh({ dispatched_at: now - 10_000 }, now)).toBe(true)
    expect(isFresh({ dispatched_at: '2026-12-28T15:59:00Z' }, now)).toBe(true)
    expect(isFresh({ dispatched_at: now / 1000 - 600 }, now)).toBe(false)
    expect(isFresh({}, now)).toBe(false)
  })
})

describe('which Aikido events reach staff', () => {
  it('alerts on new or overdue critical and high findings, failed gates and attacks', () => {
    expect(shouldAlert({ event_type: 'issue.open.created', payload: { severity: 'critical' } })).toBe(true)
    expect(shouldAlert({ event_type: 'issue.sla.breached', payload: { severity: 'high' } })).toBe(true)
    expect(shouldAlert({ event_type: 'ci.gate.failed' })).toBe(true)
    expect(shouldAlert({ event_type: 'zen.attack' })).toBe(true)
  })
  it('stays quiet on medium and low findings and on bookkeeping events', () => {
    expect(shouldAlert({ event_type: 'issue.open.created', payload: { severity: 'medium' } })).toBe(false)
    expect(shouldAlert({ event_type: 'issue.closed', payload: { severity: 'critical' } })).toBe(false)
    expect(shouldAlert({ event_type: 'ci.gate.passed' })).toBe(false)
  })
  it('writes plain sentences with no em dash, keyed per finding', () => {
    const c = alertCopy({ event_type: 'issue.open.created', payload: { issue_id: 7, severity: 'critical', type: 'leaked_secret' } })
    expect(c.subject).toBe('Aikido found a critical issue: a leaked secret')
    expect(c.dedupeKey).toBe('aikido:issue.open.created:7')
    expect(`${c.subject}${c.line}`).not.toMatch(/\u2014/)
  })
})
