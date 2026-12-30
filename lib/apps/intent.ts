import { taskOrder } from './task-index'
import type { Destination } from './products'

type Tool = (typeof taskOrder)[number]
export type AppIntent = Exclude<Tool, 'hunt' | 'guide' | 'device' | 'market'>

// Accept a task, never a destination. A pilot stays out of public launch
// links even when the account has internal access to that application.
export function publicIntent(value: unknown): AppIntent | undefined {
  return taskOrder.find(
    (id): id is AppIntent =>
      id === value && id !== 'hunt' && id !== 'guide' && id !== 'device' && id !== 'market',
  )
}

export function intentHref(tool: Tool | undefined, space?: unknown) {
  const params = new URLSearchParams()
  const id = publicIntent(tool)
  if (id) params.set('tool', id)
  if (typeof space === 'string' && /^[a-z0-9][a-z0-9_-]*$/i.test(space)) params.set('space', space)
  return params.size ? '/apps?' + params : '/apps'
}

// Rows already reflect the current viewer's permissions and selected Space.
// Never derive management links from a catalog entry, browser pin or search alias.
export function intentFor(entries: readonly Destination[], requested: unknown) {
  const id = publicIntent(requested)
  return id && entries.find((row) => row.id === id)
}

// The proxy and member shell both redirect before the Apps page. Follow the same
// rules as a library link without discarding independent query parameters.
export function appSignInSearch(pathname: string, search: string) {
  if (pathname !== '/apps') return search
  const params = new URLSearchParams(search)
  const tools = params.getAll('tool')
  if (!tools.length || (tools.length === 1 && publicIntent(tools[0]))) return search
  params.delete('tool')
  return params.size ? '?' + params : ''
}

export function appSignInDestination(pathname: string, search: string) {
  return pathname + appSignInSearch(pathname, search)
}
