import { expect, it, vi } from 'vitest'
import { optionalGameStats } from './optional-game-stats'

const read = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('./right-sidebar', () => ({ loadGameStats: read }))

it('forwards the actual member stats when the rail loads', async () => {
  const data = { streak: 3 }
  read.mockResolvedValueOnce(data)
  expect(await optionalGameStats('sample-member')).toBe(data)
  expect(read).toHaveBeenCalledWith('sample-member')
})
it('keeps the shell usable during synchronous initialization and asynchronous read failures', async () => {
  read.mockImplementationOnce(() => { throw new TypeError('Rail unavailable') })
  read.mockRejectedValueOnce(new Error('Fixture unavailable'))
  expect(await optionalGameStats('sample-member')).toBeNull()
  expect(await optionalGameStats('sample-member')).toBeNull()
})
