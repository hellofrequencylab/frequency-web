// Owner decision, 21 December 2026: the organiser may end a partner the published rule needed. These
// prove what the organiser is told first (pure), and that one closed stop puts a reward that names it
// out of reach for everyone who had not confirmed it.
import { describe, expect, it } from 'vitest'
import { closeVenue } from './graph/count-rules'
import type { HuntGraph } from './graph'
import { effectsToken, removalEffects, removalLines } from './partner-removal'
import { listInWords, playerRewardNote, rewardMissions, rewardReachLine, rewardsOutOfReach } from './reward-reach'

const SHOP = 'space-shop'
const CAFE = 'space-cafe'
const stop = (n: number, venue: string | null, more: Record<string, unknown> = {}) => ({
  mission_key: `stop-${n}`,
  ...(venue === undefined ? {} : { placements: [{ placement_key: `p${n}`, venue }] }),
  rule_groups: [],
  ...more,
})
const all = (...keys: string[]) => ({ rule_groups: [{ logic: 'all' as const, members: keys }] })
const titles = { 'stop-1': 'Sample Studio', 'stop-2': 'Sample Print Shop', 'stop-3': 'Sample Cafe' }
// Three stops, all needed. The Shop hosts the second, the Cafe the third.
const route = (): HuntGraph => ({ missions: [stop(1, null), stop(2, SHOP), stop(3, CAFE)], finish: all('stop-1', 'stop-2', 'stop-3') })
const rewards = [
  { title: 'Finisher stamp', missions: null },
  { title: 'Print Shop poster', missions: ['stop-2'] },
  { title: 'Cafe cup', missions: ['stop-3'] },
]

describe('what ending a partner changes', () => {
  it('names the stop that closes, says the Trail can still be finished, and names the reward that goes out of reach', () => {
    const effects = removalEffects({ graph: route(), venue: SHOP, titles, rewards })
    expect(effects).toEqual({
      closingStops: ['Sample Print Shop'],
      stopsLeft: 2,
      trailEnds: false,
      ruleShortened: true,
      rewards: [{ title: 'Print Shop poster', why: 'stop_closed', stops: ['Sample Print Shop'] }],
    })
    expect(removalLines(effects, 'Sample Print Shop')).toEqual([
      'This stop closes: Sample Print Shop. New visits there will not count. Anyone who already confirmed it keeps it.',
      'Players can still finish, on the 2 stops that are left.',
      'The Trail asked for more stops than will be left, so players finish on the ones that remain.',
      'Print Shop poster needs Sample Print Shop. Only players who already confirmed that stop can claim it.',
    ])
  })

  it('does not call a stop closing when another placement of it stays open, or when it was closed already', () => {
    const twoDoors: HuntGraph = { missions: [stop(1, null), { ...stop(2, SHOP), placements: [{ placement_key: 'p2', venue: SHOP }, { placement_key: 'p2b', venue: CAFE }] }], finish: all('stop-1', 'stop-2') }
    expect(removalEffects({ graph: twoDoors, venue: SHOP, titles, rewards })).toMatchObject({ closingStops: [], stopsLeft: 2, trailEnds: false, ruleShortened: false, rewards: [] })
    const already = closeVenue(route(), SHOP)
    const again = removalEffects({ graph: already, venue: SHOP, titles, rewards })
    expect(again).toMatchObject({ closingStops: [], stopsLeft: 2, trailEnds: false, rewards: [] })
    expect(removalLines(again, 'Sample Print Shop')[0]).toBe('No stop closes. Sample Print Shop hosts no stop that is open on the Trail right now.')
  })

  it('says the Trail ends when the last stop closes, and that the reward for finishing goes with it', () => {
    const lastOne: HuntGraph = { missions: [stop(2, SHOP)], finish: all('stop-2') }
    const effects = removalEffects({ graph: lastOne, venue: SHOP, titles, rewards: rewards.slice(0, 2) })
    expect(effects).toEqual({
      closingStops: ['Sample Print Shop'],
      stopsLeft: 0,
      trailEnds: true,
      ruleShortened: false,
      rewards: [
        { title: 'Finisher stamp', why: 'no_finish', stops: [] },
        { title: 'Print Shop poster', why: 'stop_closed', stops: ['Sample Print Shop'] },
      ],
    })
    const lines = removalLines(effects, 'Sample Print Shop')
    expect(lines[1]).toBe('No stop is left after this, so the Trail ends for players. Nobody can confirm a stop or finish. What players earned stays with them.')
    expect(lines[2]).toBe('Finisher stamp is for finishing. Nobody new can earn it, unless they already confirmed every stop the Trail asks for.')
    expect(lines.join(' ')).not.toMatch(/—/)
  })

  it('ends the Trail when the venue leaving is the only one still open', () => {
    const effects = removalEffects({ graph: closeVenue({ missions: [stop(2, SHOP), stop(3, CAFE)], finish: all('stop-2', 'stop-3') }, SHOP), venue: CAFE, titles, rewards: [] })
    expect(effects).toMatchObject({ closingStops: ['Sample Cafe'], stopsLeft: 0, trailEnds: true })
  })

  it('says every reward can still be earned when none names the closing stop', () => {
    const effects = removalEffects({ graph: route(), venue: SHOP, titles, rewards: [rewards[0], rewards[2]] })
    expect(effects.rewards).toEqual([])
    expect(removalLines(effects, 'Sample Print Shop').at(-1)).toBe('Every reward can still be earned.')
  })

  it('the confirm token changes when what the organiser was shown is no longer true, and is tied to the venue', () => {
    const shown = removalEffects({ graph: route(), venue: SHOP, titles, rewards })
    const same = removalEffects({ graph: route(), venue: SHOP, titles, rewards })
    // The Cafe withdrew in the meantime: ending the Shop now leaves one stop, not two.
    const later = removalEffects({ graph: closeVenue(route(), CAFE), venue: SHOP, titles, rewards })
    expect(effectsToken(SHOP, shown)).toBe(effectsToken(SHOP, same))
    expect(effectsToken(SHOP, later)).not.toBe(effectsToken(SHOP, shown))
    expect(effectsToken(CAFE, shown)).not.toBe(effectsToken(SHOP, shown))
    expect(effectsToken(SHOP, shown)).toMatch(/^[0-9a-f]{24}$/)
  })
})

describe('rewards a closed stop puts out of reach', () => {
  it('reads a reward as stop keys, or null for a reward for finishing', () => {
    expect(rewardMissions({ missions: ['stop-2', 7] })).toEqual(['stop-2'])
    expect(rewardMissions({ run_state: 'completed' })).toBeNull()
    expect(rewardMissions(null)).toBeNull()
  })

  it('lists only rewards that name a closed stop, and rewards for finishing only when no stop is open', () => {
    expect(rewardsOutOfReach(rewards, new Set(['stop-3']))).toEqual([{ title: 'Cafe cup', why: 'stop_closed', stops: ['stop-3'] }])
    expect(rewardsOutOfReach(rewards, new Set())).toEqual([])
    expect(rewardsOutOfReach(rewards, new Set(['stop-2', 'stop-3']), true).map((r) => [r.title, r.why])).toEqual([
      ['Finisher stamp', 'no_finish'], ['Print Shop poster', 'stop_closed'], ['Cafe cup', 'stop_closed'],
    ])
  })

  it('joins names in plain words', () => {
    expect([listInWords([]), listInWords(['A']), listInWords(['A', 'B']), listInWords(['A', 'B', 'C'])]).toEqual(['', 'A', 'A and B', 'A, B and C'])
  })

  it('writes one sentence for the organiser and one for the player, with no long dash', () => {
    expect(rewardReachLine({ title: 'Cafe cup', why: 'stop_closed', stops: ['Sample Cafe', 'Sample Print Shop'] })).toBe('Cafe cup needs Sample Cafe and Sample Print Shop. Only players who already confirmed those stops can claim it.')
    const positions = new Map([['stop-2', 2], ['stop-3', 3]])
    expect(playerRewardNote({ why: 'stop_closed', closedStops: ['stop-3'] }, positions)).toBe('This reward needs Stop 3, which has closed. You had not confirmed it, so the reward cannot be unlocked for now.')
    expect(playerRewardNote({ why: 'stop_closed', closedStops: ['stop-2', 'stop-3'] }, positions)).toBe('This reward needs Stop 2 and Stop 3, which have closed. You had not confirmed them, so the reward cannot be unlocked for now.')
    expect(playerRewardNote({ why: 'stop_closed', closedStops: ['unknown'] }, positions)).toBe('This reward needs a stop that has closed. You had not confirmed it, so the reward cannot be unlocked for now.')
    expect(playerRewardNote({ why: 'no_finish' }, positions)).toBe('This reward is for finishing, and no stop is left to visit. It cannot be unlocked for now.')
    expect(playerRewardNote({}, positions)).toBeNull()
  })
})
