// @vitest-environment jsdom
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// OneSky's two journeys, checked for a loading, empty, denied and recovery state and a way back to the
// library (/apps). MOCKED render in jsdom: the session, the Space lookup, the role and the saved chart are
// stand-ins, and the page chrome is a stub that prints its back link. No browser or phone was used.
type Back = { href: string; label: string }
const world = vi.hoisted(() => ({
  open: true,
  caller: 'local-member' as string | null,
  admin: true,
  visible: true,
  type: 'space',
  chart: false,
  sentry: [] as unknown[][],
}))
vi.mock('@/components/templates', () => ({
  FocusTemplate: ({ back, title, children }: { back?: Back; title?: string; children: React.ReactNode }) =>
    <main><a data-back href={back?.href}>{back?.label}</a><h1>{title}</h1>{children}</main>,
}))
vi.mock('next/navigation', () => ({
  notFound: () => { throw new Error('NOT_FOUND') },
  useParams: () => ({ slug: 'sample-studio' }),
}))
vi.mock('@sentry/nextjs', () => ({
  captureMessage: (...args: unknown[]) => { world.sentry.push(args) },
  captureException: (...args: unknown[]) => { world.sentry.push(args) },
}))
vi.mock('@/lib/resonance/chart-flag', () => ({ chartResonanceMembersOn: () => world.open }))
vi.mock('@/lib/auth', () => ({
  getCallerProfile: async () => (world.caller ? { id: world.caller } : null),
  requireProfileId: async () => { if (!world.caller) throw new Error('REDIRECT_SIGN_IN'); return world.caller },
}))
vi.mock('@/lib/spaces/store', () => ({
  getVisibleSpaceBySlug: async (slug: string) => world.visible && slug === 'sample-studio' ? { id: 's1', slug, name: 'Sample Studio', type: world.type } : null,
}))
vi.mock('@/lib/spaces/types', () => ({ isConsoleSpaceType: (type: string) => type === 'space' }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: async () => ({ canManageMembers: world.admin }) }))
// The joint branch asks the Team seat instead (lib/spaces/team-access.ts, Path A's file, not on this
// branch). The same stand-in role answers it, so this file reads the same before and after the merge.
vi.mock('@/lib/spaces/team-access', () => ({
  getCurrentTeamAccess: async (id: string) => world.caller && world.admin && world.visible && id === 's1'
    ? { actor: world.caller, canManageMembers: true, space: { id, slug: 'sample-studio', name: 'Sample Studio', type: world.type } }
    : null,
}))
vi.mock('@/lib/match/prefs', () => ({ getMyMatchPrefs: async () => ({}) }))
vi.mock('@/lib/team/profile', () => ({ isOnTeam: async () => false }))
vi.mock('@/lib/onesky/member-chart', () => ({
  memberChart: () => ({
    reading: world.chart ? { sample: true } : null,
    initial: { date: '', time: '', timeSure: 'unknown', place: null, useChart: false, resonance: false, chartPublic: false },
  }),
}))
vi.mock('@/components/onesky/onesky-explorer', () => ({ OneskyExplorer: () => <div data-explorer>chart</div> }))
vi.mock('@/components/profile/member-chart-editor', () => ({ MemberChartEditor: () => <div data-editor>birth details form</div> }))
vi.mock('@/components/onesky/client-reports', () => ({ ClientReports: () => <div data-reports>client report form</div> }))
vi.mock('@/app/(main)/spaces/[slug]/onesky/birth-city', () => ({ BirthCity: () => null }))

const { default: MemberPage } = await import('@/app/(main)/apps/onesky/page')
const { default: SpacePage } = await import('@/app/(main)/spaces/[slug]/onesky/page')
const { default: MemberLoading } = await import('@/app/(main)/apps/onesky/loading')
const { default: SpaceLoading } = await import('@/app/(main)/spaces/[slug]/onesky/loading')
const { default: MemberError } = await import('@/app/(main)/apps/onesky/error')
const { default: SpaceError } = await import('@/app/(main)/spaces/[slug]/onesky/error')
const member = async () => renderToStaticMarkup(await MemberPage())
const space = async (slug = 'sample-studio') => renderToStaticMarkup(await SpacePage({ params: Promise.resolve({ slug }) }))
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  Object.assign(world, { open: true, caller: 'local-member', admin: true, visible: true, type: 'space', chart: false, sentry: [] })
})

describe('the member journey at /apps/onesky', () => {
  it('goes back to the library from the page', async () => {
    expect(await member()).toContain('<a data-back="true" href="/apps">My apps</a>')
  })

  it('empty: with no saved chart it says what to add and opens the birth details form', async () => {
    const html = await member()
    expect(html).toContain('Add a birth date and enable your chart below. You can keep all sharing off.')
    expect(html).toContain('birth details form')
    expect(html).not.toContain('data-explorer')
  })

  it('with a chart it shows the explorer and keeps the form within reach', async () => {
    world.chart = true
    const html = await member()
    expect(html).toContain('data-explorer')
    expect(html).toContain('Birth details and privacy')
  })

  it('denied: a signed-out visitor is sent to sign in, and a switched-off feature is not found', async () => {
    world.caller = null
    await expect(member()).rejects.toThrow('REDIRECT_SIGN_IN')
    world.caller = 'local-member'
    world.open = false
    await expect(member()).rejects.toThrow('NOT_FOUND')
  })

  it('loading: shows a busy placeholder with a name', () => {
    const html = renderToStaticMarkup(<MemberLoading />)
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('aria-label="Loading OneSky"')
  })
})

describe('the management journey at /spaces/[slug]/onesky', () => {
  it('an owner or admin gets the report form and a way back to the Space’s apps', async () => {
    const html = await space()
    expect(html).toContain('client report form')
    expect(html).toContain('<a data-back="true" href="/apps?space=sample-studio">Space apps</a>')
  })

  it('denied: a signed-in person without the role is told who can prepare reports, with a way back, and no form', async () => {
    world.admin = false
    const html = await space()
    expect(html).not.toContain('client report form')
    expect(html).toContain('Client reports are for owners and admins')
    expect(html).toContain('Ask an owner or admin of Sample Studio to prepare the report, or to change your role in Team.')
    expect(html).toContain('<a data-back="true" href="/apps">My apps</a>')
    expect(html).toContain('href="/apps/onesky"')
  })

  it('stays "not found" for a Space the person cannot see, a wrong kind of Space, a bad address, a signed-out visitor and a switched-off feature', async () => {
    world.admin = false
    world.visible = false
    await expect(space()).rejects.toThrow('NOT_FOUND')
    world.visible = true
    world.type = 'personal'
    await expect(space()).rejects.toThrow('NOT_FOUND')
    world.type = 'space'
    await expect(space('second-studio')).rejects.toThrow('NOT_FOUND')
    await expect(space('../etc')).rejects.toThrow('NOT_FOUND')
    world.caller = null
    await expect(space()).rejects.toThrow('NOT_FOUND')
    world.caller = 'local-member'
    world.open = false
    await expect(space()).rejects.toThrow('NOT_FOUND')
  })

  it('loading: shows a busy placeholder with a name', () => {
    const html = renderToStaticMarkup(<SpaceLoading />)
    expect(html).toContain('aria-busy="true"')
    expect(html).toContain('aria-label="Loading OneSky"')
  })

  it('empty and recovery inside the form are in the form itself', () => {
    const form = readFileSync(join(process.cwd(), 'components/onesky/client-reports.tsx'), 'utf8')
    for (const text of ['New client report', 'Calculating…', 'Could not prepare this reading. Check the details and try again.', 'Your access to reports for this Space has ended. This session was cleared.', 'Clear session']) {
      expect(form).toContain(text)
    }
  })
})

describe('recovery when a OneSky page fails', () => {
  const failure = Object.assign(new Error('could not read 1972-11-03 23:10 Sampleton'), { digest: 'd-123' })
  const cases: [string, typeof MemberError, string, string][] = [
    ['member', MemberError, '/apps', 'My apps'],
    ['management', SpaceError, '/apps?space=sample-studio', 'Space apps'],
  ]
  for (const [name, Boundary, href, label] of cases) {
    it('the ' + name + ' page offers Try again and a way back to the library, and repeats no detail of the failure', async () => {
      const logs: unknown[][] = []
      for (const level of ['log', 'info', 'warn', 'error', 'debug'] as const) vi.spyOn(console, level).mockImplementation((...args) => { logs.push(args) })
      const reset = vi.fn()
      const host = document.createElement('div')
      document.body.append(host)
      const root = createRoot(host)
      await act(async () => { root.render(<Boundary error={failure} reset={reset} />) })
      expect(host.querySelector('[role=alert]')!.textContent).toBe('OneSky did not load. Nothing was saved or sent. Try again, or go back to your apps.')
      const back = [...host.querySelectorAll('a')].find(a => a.textContent === label)!
      expect(back.getAttribute('href')).toBe(href)
      await act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent === 'Try again')!.click() })
      expect(reset).toHaveBeenCalledTimes(1)
      // The failure is reported by its reference only. Its message can quote what a person typed.
      expect(world.sentry).toHaveLength(1)
      const said = host.innerHTML + JSON.stringify(world.sentry) + JSON.stringify(logs.map(row => row.map(String)))
      for (const secret of ['1972-11-03', '23:10', 'Sampleton']) expect(said).not.toContain(secret)
      expect(JSON.stringify(world.sentry)).toContain('d-123')
      act(() => root.unmount())
      host.remove()
      vi.restoreAllMocks()
    })
  }

  it('each route has its own loading and error file', () => {
    for (const dir of ['app/(main)/apps/onesky', 'app/(main)/spaces/[slug]/onesky']) {
      for (const file of ['loading.tsx', 'error.tsx']) expect(existsSync(join(process.cwd(), dir, file)), dir + '/' + file).toBe(true)
    }
  })
})
