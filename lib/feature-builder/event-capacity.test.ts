import { expect, it } from 'vitest'
import { cleanDraft } from './draft'

it('preserves a guest limit only on a single event', () => {
  for (const capacity of ['1','30','100000']) {
    expect(cleanDraft('event', {capacity}).capacity).toBe(capacity)
    expect(cleanDraft('series', {capacity}).capacity).toBeUndefined()
  }
  for (const capacity of ['','-12','2abc','2.1','100001','1000000','10000001','0']) {
    expect(cleanDraft('event', {capacity}).capacity).toBe('')
  }
})
