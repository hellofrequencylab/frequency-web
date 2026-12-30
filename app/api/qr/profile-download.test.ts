import { expect, it, vi } from 'vitest'
import { GET } from './route'

const fixture = vi.hoisted(() => ({ color: '#185D3B' }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: async () => ({ id: 'member', role: 'member' }) }))
vi.mock('@/lib/permissions', () => ({ getCapabilityOverrides: vi.fn() }))
vi.mock('@/lib/staff', () => ({ getStaffMember: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from: (table: string) => ({
      select() { return this },
      eq() { return this },
      maybeSingle: async () => ({
        data: table === 'profiles' ? { avatar_url: null } : {
          slug: 'member-code', purpose: 'connect', owner_profile_id: 'member', style: { fg: fixture.color },
        },
      }),
    }),
  }),
}))

it('downloads a printable SVG and picks up a saved palette change on the same personal code', async () => {
  const url = 'https://local.example/api/qr?code=personal&format=svg&download=my-qr-code'
  for (const color of ['#185D3B', '#103552']) {
    fixture.color = color
    const response = await GET(new Request(url))
    expect(response.status).toBe(200)
    expect(response.headers.get('Content-Disposition')).toContain('my-qr-code.svg')
    expect(response.headers.get('Content-Type')).toContain('image/svg+xml')
    expect((await response.text()).toLowerCase()).toContain(color.toLowerCase())
    expect(response.headers.get('Cache-Control')).toMatch(/no-cache|no-store/)
  }
})
