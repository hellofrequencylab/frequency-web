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
