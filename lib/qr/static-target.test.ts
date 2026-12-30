import { expect, it } from 'vitest'
import { staticTarget } from './static-target'

it('previews exactly the normalized URL encoded on paper', () => {
  expect(staticTarget(' https://Example.org/book?next=April#date ')).toEqual({
    host: 'example.org',
    href: 'https://example.org/book?next=April#date',
  })
})
it.each([
  'data:text/plain,hello',
  'https://user@example.org',
  'http://example.org',
  '//example.org',
  'https://127.0.0.1',
  'https://[::1]',
  'https://foo.local',
  'https://a.org/\nno',
  'https://example.org/' + 'a'.repeat(1201),
])('refuses a non-public or invalid print destination %#', (value) => {
  expect(staticTarget(value)).toBeNull()
})
