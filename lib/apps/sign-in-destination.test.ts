import { expect, it } from 'vitest'
import { appSignInDestination } from './intent'

it.each(['hunt', 'guide', 'device', 'market', 'unknown', 'qr&tool=maps', 'https%3A%2F%2Fexample.org'])(
  'withholds unsupported or ambiguous app intent %s from sign-in',
  (value) => {
    expect(appSignInDestination('/apps', '?tool=' + value + '&space=alpha')).toBe('/apps?space=alpha')
    expect(appSignInDestination('/apps', '?tool=' + value)).toBe('/apps')
  },
)
it('keeps real app intent, independent query data and other routes intact', () => {
  expect(appSignInDestination('/apps', '?tool=qr&space=alpha')).toBe('/apps?tool=qr&space=alpha')
  expect(appSignInDestination('/apps', '?q=two%20words')).toBe('/apps?q=two%20words')
  expect(appSignInDestination('/library', '?tool=hunt')).toBe('/library?tool=hunt')
})
