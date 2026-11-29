import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { PARTNER_TERMS_BODY } from './partner-terms-text'

describe('the partner terms a steward reads', () => {
  const doc = readFileSync(join(process.cwd(), 'docs/hunts/PARTNER-AGREEMENT.md'), 'utf8')

  it('is the agreement, section for section, with links reduced to their text', () => {
    const from = doc.indexOf('## What a partner is')
    const to = doc.indexOf('## Questions to settle')
    expect(from).toBeGreaterThan(0)
    expect(to).toBeGreaterThan(from)
    const body = `${doc.slice(from, to).trimEnd()}\n`.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    expect(PARTNER_TERMS_BODY).toBe(body)
  })

  it('carries every section a venue is bound by and no repository link', () => {
    for (const heading of ['What a partner is', 'Who owns what', 'Hours and staffing', 'Data roles', 'Fallback', 'Exit and withdrawal', 'Pinned terms']) {
      expect(PARTNER_TERMS_BODY).toContain(`## ${heading}`)
    }
    expect(PARTNER_TERMS_BODY).not.toMatch(/\]\(/)
    expect(PARTNER_TERMS_BODY).not.toContain('Questions to settle')
  })
})
