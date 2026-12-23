import { describe, expect, it } from 'vitest'
import { cleanSavedIds, mergeSavedAfterSync, planSavedSync } from './saved-sync'

const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((letter) => `${letter.repeat(8)}-1111-4111-8111-111111111111`)

describe('saved episode sync plan', () => {
  it('sends up only what this device saved or removed since the last sync', () => {
    expect(planSavedSync([a, b, c], [a], [a])).toEqual({ upload: [b, c], remove: [] })
    expect(planSavedSync([a], [a, b], [a, b])).toEqual({ upload: [], remove: [b] })
    expect(planSavedSync([], [], [a, b])).toEqual({ upload: [], remove: [] })
  })

  it('never sends back an episode that was removed on another device', () => {
    expect(planSavedSync([a, b], [a, b], [a])).toEqual({ upload: [], remove: [] })
    expect(mergeSavedAfterSync([a, b], [a, b], [a])).toEqual([a])
  })

  it('does not remove on the account what the account no longer holds, and does not upload what it has', () => {
    expect(planSavedSync([b], [a], [b])).toEqual({ upload: [], remove: [] })
  })

  it('keeps a save the account has not taken yet, after the account list', () => {
    expect(mergeSavedAfterSync([a, d], [a], [a, b, c])).toEqual([a, b, c, d])
    expect(mergeSavedAfterSync([], [], [a, b])).toEqual([a, b])
  })

  it('keeps a removal made while the request was away', () => {
    expect(mergeSavedAfterSync([a], [a, b], [a, b])).toEqual([a])
    expect(planSavedSync([a], [a, b], [a, b]).remove).toEqual([b])
  })
})

describe('saved episode ids from a browser', () => {
  it('accepts recording ids once each and refuses anything else outright', () => {
    expect(cleanSavedIds([a, a.toUpperCase(), b])).toEqual([a, b])
    expect(cleanSavedIds([])).toEqual([])
    for (const bad of [null, 'x', [a, 'nope'], [a, 7], [a, `${b}' or 1=1`], { 0: a }]) expect(cleanSavedIds(bad)).toBeNull()
    expect(cleanSavedIds(Array(3).fill(a), 2)).toBeNull()
  })
})
