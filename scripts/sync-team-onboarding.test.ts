import { describe, expect, it } from 'vitest'
import { TEAM_ONBOARDING_CATEGORY, TEAM_ONBOARDING_SPACE_SLUG, TRACKS } from '@/lib/team/onboarding/contract'
import { BLOCKS } from '@/lib/team/onboarding/tasks'
import { buildSyncSql, CATEGORY, describeSync, modeFrom, SPACE_SLUG, blocksByTrack, TRACK_TITLES } from './sync-team-onboarding.mts'

describe('team onboarding sync', () => {
  it('its restated facts match the contract', () => {
    expect(CATEGORY).toBe(TEAM_ONBOARDING_CATEGORY)
    expect(SPACE_SLUG).toBe(TEAM_ONBOARDING_SPACE_SLUG)
    expect(TRACK_TITLES).toEqual(Object.fromEntries(TRACKS.map((t) => [t.slug, t.title])))
  })

  it('refuses unless told exactly one of --dry-run or --sql', () => {
    expect(modeFrom([])).toBeNull()
    expect(modeFrom(['--yes'])).toBeNull()
    expect(modeFrom(['--sql', '--dry-run'])).toBeNull()
    expect(modeFrom(['--dry-run'])).toBe('dry-run')
    expect(modeFrom(['--sql'])).toBe('sql')
  })

  it('covers 6 tracks and every study block once', () => {
    const by = blocksByTrack()
    expect(by.size).toBe(6)
    expect([...by.values()].flat()).toHaveLength(BLOCKS.length)
  })

  const sql = buildSyncSql()
  const statements = sql.split(/;\n/)

  it('is one transaction with a create for each track and each block', () => {
    expect(sql.startsWith('-- GENERATED')).toBe(true)
    expect(sql.match(/^begin;$/gm)).toHaveLength(1)
    expect(sql.trimEnd().endsWith('commit;')).toBe(true)
    expect(statements.filter((s) => /^(-- .*\n)?insert into journey_plans /.test(s))).toHaveLength(6)
    expect(statements.filter((s) => s.startsWith('insert into journey_plan_items '))).toHaveLength(BLOCKS.length)
  })

  it('on an existing lesson it writes settings.onboarding and nothing else', () => {
    const updates = statements.filter((s) => s.startsWith('update '))
    expect(updates).toHaveLength(BLOCKS.length)
    for (const u of updates) {
      expect(u).toMatch(/^update journey_plan_items set settings = jsonb_set\(coalesce\(settings, '\{\}'::jsonb\), '\{onboarding\}', '.*'::jsonb\)\nwhere /)
      // Words inside the quoted facts ("set screens") are data, not SQL: count keywords outside quotes.
      expect(u.replace(/'(?:[^']|'')*'/g, "''").match(/\bset\b/g)).toHaveLength(1)
    }
    // No statement edits a Journey that exists, and nothing is ever deleted.
    expect(sql).not.toMatch(/update journey_plans|on conflict|delete from|truncate/i)
  })

  it('creates only what is missing, and only inside the track on the hq Space', () => {
    for (const s of statements.filter((x) => x.startsWith('insert into journey_plan_items '))) {
      expect(s).toContain('and not exists (select 1 from journey_plan_items where plan_id =')
      expect(s).toContain(`category = '${CATEGORY}' and space_id = (select id from spaces where slug = '${SPACE_SLUG}')`)
    }
    for (const s of statements.filter((x) => x.includes('insert into journey_plans '))) expect(s).toContain('where not exists (select 1 from journey_plans where slug =')
  })

  it('creates each track private and approved, so assignment can enroll into it', () => {
    const creates = statements.filter((s) => s.includes('insert into journey_plans'))
    expect(creates).toHaveLength(6)
    for (const s of creates) expect(s).toContain("'private', 'approved',")
  })

  it('every study block is a plain lesson: onboarding never quizzes', () => {
    const inserts = statements.filter((s) => s.startsWith('insert into journey_plan_items '))
    expect(inserts).toHaveLength(BLOCKS.length)
    for (const s of inserts) expect(s).toContain(", 'lesson', null,")
  })

  it('the dry run prints no SQL', () => {
    expect(describeSync()).not.toMatch(/insert into|update |begin;/)
    expect(describeSync()).toContain('32 study blocks across 6 tracks')
  })
})
