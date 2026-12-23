import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// QR STUDIO'S TWO JOURNEYS EACH HAVE THEIR STATES AND A WAY BACK TO THE LIBRARY (round 4). Read from the
// source: this proves the states are wired, not how they look. No browser or phone was used.
const read = (p: string) => readFileSync(p, 'utf8')
const MEMBER = 'app/(main)/codes/page.tsx'
const SPACE = 'app/(main)/spaces/[slug]/settings/qr/page.tsx'
const BODY = 'app/(main)/spaces/[slug]/settings/qr/qr-body.tsx'

describe('the member journey (/codes, and a scanned code)', () => {
  it('has a way back to the app library', () => {
    expect(read(MEMBER)).toContain("back={{ href: '/apps', label: 'My apps' }}")
  })
  it('loads, refuses a signed-out visitor, and recovers', () => {
    expect(existsSync('app/(main)/codes/loading.tsx')).toBe(true)
    expect(read(MEMBER)).toContain('await requireProfileId()')
    expect(existsSync('app/(main)/error.tsx')).toBe(true)
  })
  it('says so when there is nothing yet', () => {
    expect(read('app/(main)/codes/marketing-codes.tsx')).toMatch(/EmptyState|No .* yet|cards\.length === 0/)
  })
  it('a code that is off, expired or unknown lands on a page with a way out', () => {
    expect(read('app/q/[slug]/route.ts')).toContain("to('/code-unavailable')")
    expect(read('app/code-unavailable/page.tsx')).toContain('href="/"')
  })
})

describe('the management journey (/spaces/<slug>/settings/qr)', () => {
  it('has a way back to the Space console and to the Space app library', () => {
    const page = read(SPACE)
    expect(page.match(/back=\{consoleBack\(slug, 'marketing'\)\}/g)).toHaveLength(2)
    expect(page.match(/actions=\{libraryLink\}/g)).toHaveLength(2)
    expect(page).toContain("'/apps?space=' + encodeURIComponent(slug)")
  })
  it('hides itself from someone who does not manage the Space, and explains a switched-off or role-locked tool', () => {
    expect(read(SPACE)).toContain('if (!canManage && !staffViewing) notFound()')
    expect(read(BODY)).toContain('<FeatureLockedNotice')
    expect(existsSync('app/(main)/spaces/not-found.tsx')).toBe(true)
  })
  it('loads, shows an empty library, and recovers when totals cannot be read', () => {
    expect(existsSync('app/(main)/spaces/[slug]/loading.tsx')).toBe(true)
    expect(read(BODY)).toContain('<Suspense fallback={<StatsSkeleton />}>')
    expect(read('components/spaces/qr-splash-form.tsx')).toContain('title="No codes yet."')
    expect(read(BODY)).toContain('Scan totals are unavailable. Refresh to try again.')
    expect(existsSync('app/(main)/spaces/error.tsx')).toBe(true)
  })
})
