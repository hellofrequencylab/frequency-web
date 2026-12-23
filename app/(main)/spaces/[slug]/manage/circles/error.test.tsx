import { expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

// The Space's Circles manager when its load fails. The nearest boundary used to be the Spaces one,
// whose only link is the Spaces directory, so an owner lost both the manager and the way back to
// their apps. Rendered statically; no browser was used.

vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn() }))
vi.mock('next/navigation', () => ({ useParams: () => ({ slug: 'sample-studio' }) }))
vi.mock('next/link', () => ({
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}))

import ManageCirclesError from './error'

it('offers a retry, the Space console and the way back to the Space apps library', () => {
  const html = renderToStaticMarkup(<ManageCirclesError error={new Error('boom')} reset={() => {}} />)
  expect(html).toContain('Try again')
  expect(html).toContain('href="/apps?space=sample-studio"')
  expect(html).toContain('href="/spaces/sample-studio/manage?section=programs"')
  expect(html).not.toContain('boom')
})
