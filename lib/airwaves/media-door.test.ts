import { describe, expect, it } from 'vitest'
import {
  isRecordingRestricted, mediaDoorPath, mediaLinkTtlSeconds, MEDIA_LINK_MAX_SECONDS, MEDIA_LINK_MIN_SECONDS,
} from './types'

describe('the media door address', () => {
  it('names the recording and a file extension a podcast app can read, and nothing about storage', () => {
    expect(mediaDoorPath('rec-1', 'audio/mpeg')).toBe('/api/airwaves/media/rec-1/audio.mp3')
    expect(mediaDoorPath('rec-1', 'audio/mp4; codecs=mp4a')).toBe('/api/airwaves/media/rec-1/audio.m4a')
    expect(mediaDoorPath('rec-1', 'video/mp4')).toBe('/api/airwaves/media/rec-1/video.mp4')
    expect(mediaDoorPath('rec-1', 'video/x-unknown')).toBe('/api/airwaves/media/rec-1/video.mp4')
    expect(mediaDoorPath('rec-1', null)).toBe('/api/airwaves/media/rec-1/audio.mp3')
    expect(mediaDoorPath('a/b?c', 'audio/mpeg')).toBe('/api/airwaves/media/a%2Fb%3Fc/audio.mp3')
  })
})

describe('how long a link from the door lives', () => {
  it('is twice the running time plus ten minutes, between ten minutes and four hours', () => {
    expect(mediaLinkTtlSeconds(600)).toBe(1800)
    expect(mediaLinkTtlSeconds(1)).toBe(MEDIA_LINK_MIN_SECONDS + 2)
    expect(mediaLinkTtlSeconds(60 * 60 * 10)).toBe(MEDIA_LINK_MAX_SECONDS)
    for (const unknown of [null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(mediaLinkTtlSeconds(unknown)).toBe(MEDIA_LINK_MAX_SECONDS)
    }
    expect(MEDIA_LINK_MAX_SECONDS).toBe(4 * 60 * 60)
  })
})

describe('a restricted recording', () => {
  it('is any price other than free, or any entitlement key', () => {
    expect(isRecordingRestricted({ price: { mode: 'free' }, requiredEntitlement: null })).toBe(false)
    expect(isRecordingRestricted({ price: { mode: 'free' }, requiredEntitlement: '  ' })).toBe(false)
    expect(isRecordingRestricted({ price: { mode: 'free' }, requiredEntitlement: 'supporters' })).toBe(true)
    expect(isRecordingRestricted({ price: { mode: 'fixed', amountCents: 500 }, requiredEntitlement: null })).toBe(true)
  })
})
