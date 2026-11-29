import { describe, it, expect } from 'vitest'
import {
  ACQUISITION_CHANNELS,
  channelTag,
  deriveChannel,
  isChannel,
  referrerHost,
} from './channels'
import { TRAIT_REGISTRY } from '@/lib/traits/registry'

describe('acquisition channels', () => {
  it('every channel has a registered source_<channel> tag', () => {
    const keys = new Set(TRAIT_REGISTRY.map((t) => t.key))
    for (const c of ACQUISITION_CHANNELS) {
      expect(keys.has(channelTag(c)), `missing registry tag for ${c}`).toBe(true)
    }
  })

  it('isChannel guards the taxonomy', () => {
    expect(isChannel('qr_scan')).toBe(true)
    expect(isChannel('nope')).toBe(false)
  })

  describe('deriveChannel — entry route wins', () => {
    it('classifies the person/QR/event/donor routes by landing path', () => {
      expect(deriveChannel({ landing: '/q/abc123' })).toBe('qr_scan')
      expect(deriveChannel({ landing: '/join/tok' })).toBe('referral')
      expect(deriveChannel({ landing: '/events/summer-bbq' })).toBe('event_guest')
      expect(deriveChannel({ landing: '/give' })).toBe('donor')
    })

    it('entry route beats a utm param', () => {
      expect(deriveChannel({ landing: '/q/x', utm: { medium: 'email' } })).toBe('qr_scan')
    })
  })

  describe('deriveChannel — utm', () => {
    it('reads medium + source', () => {
      expect(deriveChannel({ landing: '/', utm: { medium: 'email' } })).toBe('email')
      expect(deriveChannel({ landing: '/', utm: { medium: 'video' } })).toBe('video')
      expect(deriveChannel({ landing: '/', utm: { source: 'youtube' } })).toBe('video')
      expect(deriveChannel({ landing: '/', utm: { medium: 'cpc', source: 'facebook' } })).toBe('social')
      expect(deriveChannel({ landing: '/', utm: { source: 'tiktok' } })).toBe('social')
      expect(deriveChannel({ landing: '/', utm: { source: 'google' } })).toBe('search')
      expect(deriveChannel({ landing: '/', utm: { medium: 'referral' } })).toBe('referral')
    })
  })

  describe('deriveChannel — paid search', () => {
    it('a Google Ads click id is paid search, even with a plain google.com referrer and no utm', () => {
      expect(deriveChannel({ landing: '/start', gclid: 'Cj0KCQ', ref: 'https://www.google.com/' })).toBe('paid_search')
    })

    it('cpc/ppc from a search engine is paid search; cpc from a social network stays social', () => {
      expect(deriveChannel({ landing: '/', utm: { source: 'google', medium: 'cpc' } })).toBe('paid_search')
      expect(deriveChannel({ landing: '/', utm: { source: 'bing', medium: 'ppc' } })).toBe('paid_search')
      expect(deriveChannel({ landing: '/', utm: { source: 'facebook', medium: 'cpc' } })).toBe('social')
    })

    it('an entry route still wins over a click id', () => {
      expect(deriveChannel({ landing: '/q/abc', gclid: 'Cj0KCQ' })).toBe('qr_scan')
    })
  })

  describe('deriveChannel — referrer host', () => {
    it('classifies an AI answer engine as ai_answer, ahead of search and organic (SCAN-671)', () => {
      expect(deriveChannel({ landing: '/', ref: 'https://chatgpt.com/' })).toBe('ai_answer')
      expect(deriveChannel({ landing: '/', ref: 'https://www.perplexity.ai/search?q=x' })).toBe('ai_answer')
      expect(deriveChannel({ landing: '/', ref: 'https://gemini.google.com/app' })).toBe('ai_answer')
      expect(deriveChannel({ landing: '/', ref: 'https://copilot.microsoft.com/' })).toBe('ai_answer')
      expect(deriveChannel({ landing: '/', utm: { source: 'chatgpt.com' } })).toBe('ai_answer')
      // Plain Google search is still search.
      expect(deriveChannel({ landing: '/', ref: 'https://www.google.com/search?q=x' })).toBe('search')
    })

    it('classifies search / social / video / organic', () => {
      expect(deriveChannel({ landing: '/', ref: 'https://www.google.com/search?q=x' })).toBe('search')
      expect(deriveChannel({ landing: '/', ref: 'https://t.co/abc' })).toBe('social')
      expect(deriveChannel({ landing: '/', ref: 'https://youtu.be/abc' })).toBe('video')
      expect(deriveChannel({ landing: '/', ref: 'https://someblog.example/post' })).toBe('organic')
    })
  })

  describe('deriveChannel — direct', () => {
    it('no utm + no referrer → direct', () => {
      expect(deriveChannel({ landing: '/' })).toBe('direct')
      expect(deriveChannel({})).toBe('direct')
    })
  })

  it('referrerHost extracts hostname, null on garbage', () => {
    expect(referrerHost('https://Instagram.com/p/1')).toBe('instagram.com')
    expect(referrerHost('not a url')).toBe(null)
    expect(referrerHost(null)).toBe(null)
  })

  it('reads a bare site name, which is all a new first-touch cookie keeps (EMAIL-087)', () => {
    expect(referrerHost('www.google.com')).toBe('www.google.com')
    expect(deriveChannel({ landing: '/', ref: 'www.google.com' })).toBe('search')
    expect(deriveChannel({ landing: '/', ref: 't.co' })).toBe('social')
  })
})
