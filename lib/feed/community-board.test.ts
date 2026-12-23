import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// The feed's "next gathering" card reads events with the member's own client. One column that
// client may not read refuses the whole read, and the reader's fail-safe turns that into an empty
// card (LIVE-4697). So the columns it asks for are checked against the ones the migration revoked.
const revoked = readFileSync('supabase/migrations/20270330000000_events_pii_column_revoke.sql', 'utf8')
  .split('\nrevoke select (')[1]
  .split(')')[0]
  .split(',')
  .map((c) => c.trim())

describe('the community board only asks for event columns a member may read', () => {
  it('names no revoked column', () => {
    const src = readFileSync('lib/feed/community-board.ts', 'utf8')
    const asked = /\.from\('events'\)\s*\.select\('([^']+)'\)/.exec(src)?.[1].split(',').map((c) => c.trim()) ?? []
    expect(revoked).toContain('location')
    expect(asked).toContain('title')
    expect(asked.filter((c) => revoked.includes(c))).toEqual([])
  })
})
