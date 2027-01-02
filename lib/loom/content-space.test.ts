import { expect, it } from 'vitest'
import { contentLoomSpace } from './content-space'

it('files legacy personal photos under their author, never the network', () => {
  for (const id of [null, undefined, 'root']) expect(contentLoomSpace(id, 'root') ?? 'mine').toBe('mine')
})

it('keeps the actual Space even when root lookup fails', () => {
  for (const root of [null, 'root']) expect(contentLoomSpace('studio', root)).toBe('studio')
})
