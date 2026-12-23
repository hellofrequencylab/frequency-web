// Round 4: every Hunts screen a member or an operator lands on offers a way back, and the shared
// loading, error and not-found screens cover the whole section. This reads the source: it proves the
// link is declared, not that a browser draws it.
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = process.cwd()
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8')
const APPS = "back={{ href: '/apps', label: 'My apps' }}"

describe('Hunts: a way back from every screen', () => {
  it.each([
    ['the Trail a member is walking', 'app/(main)/hunts/[slug]/play/page.tsx', APPS],
    ['the Hunt a member reads before starting', 'app/(main)/hunts/[slug]/page.tsx', APPS],
    ["the organiser's list of trails", 'app/(main)/hunts/edit/page.tsx', APPS],
    ['route health', 'app/(main)/hunts/[slug]/health/page.tsx', "back={{ href: '/hunts/edit', label: 'Your trails' }}"],
    ['the partner list', 'app/(main)/hunts/edit/[id]/partners/page.tsx', "back={{ href: `/hunts/edit/${id}`, label: 'Hunt' }}"],
    ['passes and store items', 'components/hunts/commerce-admin.tsx', "back={{ href: `/hunts/edit/${view.huntId}`, label: 'Hunt' }}"],
    ['the venue report', 'app/(main)/hunts/[slug]/report/page.tsx', APPS],
    ["a steward's invite", 'app/(main)/hunts/partners/[huntId]/[spaceId]/page.tsx', APPS],
    ['the reward station', 'app/(main)/hunts/station/page.tsx', APPS],
    ['the staff proof check', 'components/hunts/staff-proof-screens.tsx', APPS],
    ['the held-claim queue', 'components/hunts/staff-proof-screens.tsx', "back={{ href: '/hunts/staff', label: 'Check a proof' }}"],
    ['Trail moderation', 'components/hunts/moderation-screens.tsx', APPS],
  ])('%s', (_screen, path, link) => {
    expect(read(path)).toContain(link)
  })

  it('the editor steps back to the list of trails from its first step', () => {
    expect(read('components/hunts/trail-editor.tsx')).toContain("router.push('/hunts/edit')")
  })

  it('the library the links return to exists, and so do the shared loading, error and not-found screens', () => {
    for (const path of ['app/(main)/apps/page.tsx', 'app/(main)/loading.tsx', 'app/(main)/error.tsx', 'app/(main)/not-found.tsx']) expect(existsSync(join(ROOT, path)), path).toBe(true)
  })
})
