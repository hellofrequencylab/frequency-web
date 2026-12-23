import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

// Round 5: a member has a way back to their app library from a Circle page and from /circles, not
// only through the shell's Apps link. The Circle shell is rendered for real. The Circles index and
// the route's own states are read as source (the index needs the map and a full data load to
// render), so those cases prove the link is declared, not that a browser draws it.

vi.mock('@/app/themes/active/members-b', () => ({}))
vi.mock('@/app/themes/active/members-community', () => ({}))
vi.mock('@/lib/supabase/server', () => ({ createClient: () => { throw new Error('No IO for this fixture') } }))
vi.mock('@/lib/events/going-counts', () => ({ goingCountsByEvent: () => { throw new Error('No IO for this fixture') } }))
import { FqCircleShell } from './circle-shell'

const props = { notices: null, coverImage: null, name: 'Morning Walkers', subline: '8 members', invite: null, primary: null, admin: null, sister: null, nextEvent: null, myProfileId: null, tabs: [], tabTools: null, about: null, hostLine: null, memberCount: 8, memberCap: 12, children: 'Circle feed' }
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8')

describe('a Circle page', () => {
  it('a signed-in member gets a way back to Circles and to their app library', () => {
    const html = renderToStaticMarkup(FqCircleShell({ ...props, libraryLink: true }))
    expect(html).toContain('href="/circles"')
    expect(html).toMatch(/<a[^>]*href="\/apps"[^>]*>(?:<svg.*?<\/svg>)?My apps<\/a>/)
  })
  it('a visitor gets the way back to Circles and no link to a library they do not have', () => {
    const html = renderToStaticMarkup(FqCircleShell(props))
    expect(html).toContain('href="/circles"')
    expect(html).not.toContain('href="/apps"')
  })
  it('the route passes the signed-in answer, not a constant', () => {
    expect(read('app/(main)/circles/[slug]/(circle)/layout.tsx')).toContain('libraryLink={!!user}')
  })
})

describe('/circles', () => {
  const src = read('components/frequency/members/circles/circles-body.tsx')
  it('a signed-in member gets a way back to their app library, above the list', () => {
    const link = src.indexOf('<Link className="mu-back fqm-back" href="/apps">')
    expect(link).toBeGreaterThan(-1)
    expect(src.slice(link - 120, link)).toContain('{signedIn && (')
    expect(src.slice(link, link + 120)).toContain('My apps')
  })
})

describe('when a Circle does not load or is not there', () => {
  it.each([
    ['the error screen', 'app/(main)/circles/error.tsx'],
    ['the not-found screen', 'app/(main)/circles/not-found.tsx'],
  ])('%s leads back to Circles, where the library link is', (_label, path) => {
    const src = read(path)
    expect(src).toContain('href="/circles"')
    expect(src).toContain('cta="Back to Circles"')
  })
  it('both routes have a loading screen', () => {
    for (const path of ['app/(main)/circles/loading.tsx', 'app/(main)/circles/[slug]/loading.tsx']) expect(read(path).length).toBeGreaterThan(0)
  })
})
