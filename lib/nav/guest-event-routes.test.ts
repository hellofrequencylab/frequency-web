import { describe, expect, it } from 'vitest'
import { memberEventRewrite } from './member-event-rewrite'
import { isAnonPublicDetail, PUBLIC_DETAIL_PATTERNS } from './public-detail-routes'

describe('signed-out event guest links', () => {
  it('lets seat and ticket pages verify the link without publishing it in the sitemap', () => {
    for (const path of [
      '/events/yoga-rave/seat/00000000-0000-4000-8000-000000000001',
      '/events/yoga-rave/ticket/r00000000000040008000000000000001.ABCdef1234567890_-ABCD',
      // An invalid token in a normal path reaches the page's neutral inactive state.
      '/events/yoga-rave/seat/expired',
      '/events/yoga-rave/ticket/invalid',
    ]) {
      expect(isAnonPublicDetail(path), path).toBe(true)
      expect(PUBLIC_DETAIL_PATTERNS.some((re) => re.test(path)), path).toBe(false)
      expect(memberEventRewrite(path, false), path).toBeNull()
      expect(memberEventRewrite(path, true), path).toBeNull()
    }
  })

  it('excludes reserved event destinations, the member ticket and all neighboring tools', () => {
    for (const slug of ['new', 'calendar', 'drafts', 'scan', 'claim', 'mine', 'manage']) {
      expect(isAnonPublicDetail('/events/' + slug + '/seat/key'), slug).toBe(false)
      expect(isAnonPublicDetail('/events/' + slug + '/ticket/key'), slug).toBe(false)
    }
    for (const suffix of ['ticket', 'seat', 'manage', 'manage/ticket', 'full', 'edit', 'scan/key', 'settings/key']) {
      expect(isAnonPublicDetail('/events/yoga-rave/' + suffix), suffix).toBe(false)
    }
  })

  it('rejects missing, extra, encoded and malformed path segments', () => {
    for (const path of [
      '/events//seat/key', '/events/../ticket/key', '/events/a%2Fb/ticket/key',
      '/events/a/ticket/', '/events/a/seat//key', '/events/a/ticket/key/edit',
      '/events/a/manage/seat/key', '/events/a/seat/..', '/events/a/ticket/.',
      '/events/a/seat/key%2Fmanage', '/events/a/seat/key\\edit', '/events/a/ticket/key?next=/',
      '/events/a/seat/key#anchor', '/events/a/seat/a b', '/other/events/a/seat/key',
    ]) {
      expect(isAnonPublicDetail(path), path).toBe(false)
    }
  })
})
