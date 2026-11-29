import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'

// ── The publication gate on listEventsForSpace, and the ONE caller allowed past it ───────────────
//
// Source-level (the house archetype, app/(main)/walkthrough-actions.test.ts) because every failure
// here is SILENT at runtime: nothing throws when a draft renders on a public page, it just renders.
//
// WHAT WENT WRONG, 2026-08-20. listEventsForSpace reads through the SERVICE-ROLE client, so RLS is
// bypassed and its own query is the only gate there is — and it had none: `space_id`, and
// optionally a start date. `SpaceEvent.status` has carried the comment "public readers filter on
// it" since the field was added, and not one public reader did. So an unpublished draft, or a
// `private` event, on a Space rendered on that Space's PUBLIC profile.
//
// The fix makes the SAFE read the default and the unsafe read the thing you ask for by name.

const store = readFileSync('lib/events/store.ts', 'utf8')
const consoleCalendar = readFileSync('app/(main)/spaces/[slug]/settings/calendar/page.tsx', 'utf8')
// ADR-1389: the operator console's read moved into ONE shared loader, which the console and the Admin
// mode of the public Calendar tab both call behind a manager gate.
const adminLoader = readFileSync('lib/calendar/admin-calendar.ts', 'utf8')
const calendarTab = readFileSync('app/(main)/spaces/[slug]/(profile)/calendar/page.tsx', 'utf8')
const teamSuite = readFileSync('lib/calendar/team-suite.ts', 'utf8')

/** Comments stripped: a gate described in a comment is exactly what failed here. */
const code = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('listEventsForSpace gates on publication by default', () => {
  const body = code(store)

  it('the three predicates are applied in the query, not left to callers', () => {
    expect(body).toContain("if (!opts.includeUnpublished)")
    expect(body).toContain(".eq('status', 'published')")
    expect(body).toContain(".in('visibility', ['public', 'unlisted'])")
    expect(body).toContain(".is('removed_at', null)")
  })

  it('the escape hatch is opt-IN, so a caller that asks for nothing gets the safe read', () => {
    // The negation is the whole contract: `!opts.includeUnpublished` means the gate runs unless
    // someone names the option. An inverted flag (`opts.publicOnly`) would put every future caller
    // one forgotten argument away from the bug this closed.
    expect(body).toContain('includeUnpublished?: boolean')
    expect(body).not.toContain('publicOnly')
  })
})

describe('exactly one caller opts out, and it is the team calendar loader', () => {
  it('the team calendar loader asks for unpublished rows explicitly, and only managers reach it', () => {
    expect(code(adminLoader)).toContain('includeUnpublished: true')
    // ONE loader reads the team calendar (lib/calendar/team-suite.ts, owner 2026-11-29, rewrite approved
    // "Yes, rewrite them"), and both of its callers gate on managing the Space before they call it.
    expect(code(teamSuite)).toContain('loadAdminCalendar(')
    // The console: gated on managing the Space before it loads.
    expect(code(consoleCalendar)).toContain('resolveSpaceManageAccess(')
    expect(code(consoleCalendar)).toMatch(/if \(!canManage && !staffViewing\) notFound\(\)[\s\S]*loadTeamCalendarSuite\(/)
    // The Space's Calendar tab: the Admin view reaches the loader only behind adminAllowed (a manager
    // with the events function, or staff), and every other viewer gets the guest calendar and returns
    // before it. An admin gets both views loaded, so Admin / Public flips in place (owner 2026-11-29,
    // "Yes, rewrite it").
    const tab = code(calendarTab)
    expect(tab).toContain('CalendarWorkspace')
    expect(tab).not.toContain('loadAdminCalendar(')
    expect(tab).toMatch(/resolveSpaceManageAccess\([\s\S]*if \(!adminAllowed\) \{[\s\S]*return \([\s\S]*\{publicCalendar\}[\s\S]*loadTeamCalendarSuite\(/)
    expect(tab.split('loadTeamCalendarSuite(').length).toBe(2)
    expect(tab).not.toContain('includeUnpublished')
  })

  it('🔴 nothing else in the app opts out of the publication gate', async () => {
    const { execSync } = await import('node:child_process')
    const hits = execSync("git grep -l 'includeUnpublished' -- app lib components", { encoding: 'utf8' })
      .split('\n')
      .filter(Boolean)
      .filter((f) => !f.endsWith('.test.ts') && f !== 'lib/events/store.ts')
    expect(hits).toEqual(['lib/calendar/admin-calendar.ts'])
  })

  it('🔴 no PUBLIC reader asks for unpublished rows', async () => {
    // The public Space surfaces, by file. If a future edit adds `includeUnpublished` to any of
    // them, a draft goes back on a public page and this fails instead of a member finding it.
    //
    // ⚠️ TWO READERS LEFT THIS LIST on 2026-08-24 because their FILES were deleted (LIVE-067):
    // components/widgets/entity/entity-offerings.tsx and lib/spaces/profile-presence.ts were part
    // of the '/spaces/*' layout-module family that no page ever mounted. The positive control below
    // is what makes shrinking this list safe: a reader that still exists but stopped calling
    // listEventsForSpace fails loudly instead of quietly dropping off.
    //
    // ⚠️ A THIRD LEFT on 2026-11-16 the same way (SCAN-1240, owner's call): the FILE
    // components/spaces/dashboard/space-dashboard.tsx was deleted. No page mounted it; the /manage
    // landing is manage-dashboard.tsx, which does not read events.
    const PUBLIC_READERS = [
      'components/widgets/entity/entity-cta.tsx',
      'lib/spaces/content-data.ts',
      'lib/spaces/profile-stats.ts',
    ]
    for (const f of PUBLIC_READERS) {
      const src = code(readFileSync(f, 'utf8'))
      // Positive control first: the file really does still call the function this test is about,
      // so a rename cannot turn this into an assertion that passes by looking at nothing.
      expect(src, `${f} should still call listEventsForSpace`).toContain('listEventsForSpace(')
      expect(src, `${f} must not opt out of the publication gate`).not.toContain('includeUnpublished')
    }
  })
})
