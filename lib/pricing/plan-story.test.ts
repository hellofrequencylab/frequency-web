import { describe, expect, it } from 'vitest'
import { PLAN_STORY } from './plan-story'

describe('public plan story', () => {
  const copy = Object.values(PLAN_STORY).join(' ')

  // Owner 2026-11-19: "You can start a free space with a Crew account." The Oct 22 ruling (ADR-1818) stands.
  // Owner 2026-12-14 (ADR-2021, LIVE-3851): a Space is free and Crew backs the work, so the 2026-12-02 pin
  // ("A Space comes with Crew", "Crew runs your Space") is retired with the keys that carried it.
  it('says a Space is free, and never that a Space comes with Crew', () => {
    expect(PLAN_STORY.lines).toBe('People join free and open a Space free. Business sells.')
    expect(copy).toContain('Opening a Space is free')
    expect(copy).not.toMatch(/a space comes with crew|crew runs your|every leadership tool/i)
    expect(copy).not.toMatch(/host free with crew|six tiers/i)
  })

  // Owner 2026-11-18 (ADR-1978): "Free spaces cannot sell." "If a Crew member starts a free space, they
  // can take donations." The fee-only free selling rate was withdrawn, so the neutral wording that
  // waited on it is replaced by the rule. Pin rewrite approved by the owner the same day.
  // Owner 2026-12-02 (LIVE-2754): the plan that takes donations and tips is Crew, so the line names Crew.
  it('says selling starts at Business and Crew takes donations and tips only', () => {
    expect(PLAN_STORY.selling).toContain('Selling starts at Business')
    expect(PLAN_STORY.selling).toContain('Crew sells nothing')
    expect(PLAN_STORY.rate).toContain('one finder’s fee, charged once on their first purchase and capped')
    expect(PLAN_STORY.rate).toContain('Tips have no platform fee on any plan, though card processing still applies')
    expect(PLAN_STORY.selling).not.toContain('Free Spaces use the fee-only selling rate')
    expect(copy).not.toMatch(/\b\d+%|\$\d|grandfathered|founder badge|midnight|—/i)
  })

  it('keeps Founding Year distinct from Founding Member and avoids a lifetime price promise', () => {
    expect(PLAN_STORY.founding).toContain('Founding Member is free early-member recognition')
    expect(PLAN_STORY.founding).toContain('Founding Year is a separate paid first-year offer')
    expect(PLAN_STORY.founding).toContain('January 31, 2027')
    expect(PLAN_STORY.founding).not.toMatch(/grandfathered|as long as you keep|founder badge/i)
  })

  // ADR-2021 (LIVE-3851): three cards, Member, Business and Collective, with Crew as support.
  it('tells the three-card story (ADR-2021)', () => {
    expect(PLAN_STORY.ladder).toContain('Three cards')
    for (const plan of ['Member', 'Business', 'Collective', 'Crew']) expect(PLAN_STORY.ladder).toContain(plan)
    expect(PLAN_STORY.crew).toContain('back the people and the work')
    expect(PLAN_STORY.crew).not.toMatch(/CRM|leadership tool/)
  })
})

// LIVE-3812 (owner ruling 2026-12-14, "Support only, Spaces stay free"): the keys every live surface reads say a
// Space is free and Crew backs the work, and none of them names Crew as the price of a Space.
describe('the free-Space story (LIVE-3812)', () => {
  const live = [PLAN_STORY.spineFree, PLAN_STORY.linesFree, PLAN_STORY.ladderFree, PLAN_STORY.everyToolFree, PLAN_STORY.spaceFree, PLAN_STORY.crewSupport]
  it('says a Space is free and Crew is support', () => {
    expect(PLAN_STORY.linesFree).toContain('open a Space free')
    expect(PLAN_STORY.spaceFree).toContain('Opening a Space is free')
    expect(PLAN_STORY.crewSupport).toContain('back the people and the work')
    for (const line of live) expect(line).not.toMatch(/Crew runs|comes with Crew|runs on Crew|needs Crew|—/)
  })
})
