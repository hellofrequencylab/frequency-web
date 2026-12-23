// WHAT A TO-DO OPENS TO (owner 2026-12-15: "I want todos to be clickable, with a dropdown description,
// links, and details underneath"). A to-do's `notes` are plain text, often a sentence or two and then a
// line per link ("Sales page: https://..."). This pure module splits that text into the description a
// person reads and the links they tap, and reads the "Group: title" habit in to-do titles as a real
// group header, so a long project reads as a few short lists. No React, no IO.

import { followUpSource } from '@/lib/crm/follow-up-source'
import { classifyUrl } from './project-links'

interface TodoLink {
  href: string
  label: string
}

/** One run of a description line: plain words, or a web address to draw as a link. */
interface TodoTextRun {
  text: string
  href?: string
}

interface TodoDetails {
  /** The description, line by line, each line split into words and links. */
  lines: TodoTextRun[][]
  /** The lines that were only a link ("Label: https://..." or a bare address), in order, no repeats. */
  links: TodoLink[]
}

const LINK_LINE_RE = /^\s*(?:[-*•]\s*)?(?:(.{1,80}?)\s*[:\-–]\s+)?(https?:\/\/[^\s<>"']+)\s*$/i
const INLINE_URL_RE = /https?:\/\/[^\s<>"']+/gi

function cleanUrl(raw: string): string {
  return raw.replace(/[.,;:!?)\]]+$/, '')
}

function safeHref(raw: string): string | null {
  try {
    const url = new URL(cleanUrl(raw))
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

/** A short name for a bare address: what it is when we know (Instagram, Event), its host otherwise. */
function nameOf(href: string): string {
  const named = classifyUrl(href)
  if (named.kind !== 'link' && named.kind !== 'website') return named.label
  try {
    const url = new URL(href)
    const path = url.pathname.replace(/\/+$/, '')
    return `${url.hostname.replace(/^www\./, '')}${path.length > 1 && path.length <= 28 ? path : ''}`
  } catch {
    return named.label
  }
}

/** Split a to-do's notes into the description and its links. Empty in, empty out. */
export function todoDetails(notes: string | null | undefined): TodoDetails {
  const lines: TodoTextRun[][] = []
  const links: TodoLink[] = []
  const seen = new Set<string>()
  const source = followUpSource(notes)
  if (source) {
    links.push({ href: source.href, label: 'Open conversation' })
    seen.add(source.href)
  }
  for (const raw of String(source?.description ?? notes ?? '').slice(0, 8000).split(/\r?\n/)) {
    const line = raw.trim()
    if (!line) continue
    const only = LINK_LINE_RE.exec(line)
    const href = only ? safeHref(only[2]) : null
    if (only && href) {
      if (seen.has(href)) continue
      seen.add(href)
      links.push({ href, label: (only[1] ?? '').trim() || nameOf(href) })
      continue
    }
    const runs: TodoTextRun[] = []
    let at = 0
    for (const m of line.matchAll(INLINE_URL_RE)) {
      const shown = cleanUrl(m[0])
      const inline = safeHref(shown)
      if (!inline) continue
      if (m.index > at) runs.push({ text: line.slice(at, m.index) })
      runs.push({ text: shown, href: inline })
      at = m.index + shown.length
    }
    if (at < line.length) runs.push({ text: line.slice(at) })
    lines.push(runs)
  }
  return { lines, links }
}

const GROUP_RE = /^([^:]{2,40}):\s+(\S.*)$/

/** "Get oriented: Sign in" reads as group "Get oriented", title "Sign in". A title with no such lead,
 *  or one whose lead is an address or a time ("Call at 10:30"), has no group. */
export function splitTodoTitle(title: string): { group: string | null; title: string } {
  const m = GROUP_RE.exec(title.trim())
  if (!m || /https?$/i.test(m[1]) || /\d$/.test(m[1])) return { group: null, title: title.trim() }
  return { group: m[1].trim(), title: m[2].trim() }
}

export interface TodoGroup<T> {
  /** The header, or null for the to-dos that sit under no header. */
  name: string | null
  todos: { todo: T; title: string }[]
}

/** Gather to-dos under the group their title names, in the order each group first appears. A lead only
 *  counts as a group when at least two to-dos in `all` share it, so one stray colon makes no header.
 *  With no shared lead at all there is one group with no name, and every title stays whole. */
export function groupTodos<T extends { title: string }>(todos: readonly T[], all: readonly T[] = todos): TodoGroup<T>[] {
  const counts = new Map<string, number>()
  for (const t of all) {
    const g = splitTodoTitle(t.title).group
    if (g) counts.set(g.toLowerCase(), (counts.get(g.toLowerCase()) ?? 0) + 1)
  }
  const groups: TodoGroup<T>[] = []
  const byKey = new Map<string, TodoGroup<T>>()
  for (const todo of todos) {
    const split = splitTodoTitle(todo.title)
    const shared = split.group !== null && (counts.get(split.group.toLowerCase()) ?? 0) >= 2
    const key = shared ? split.group!.toLowerCase() : ''
    let group = byKey.get(key)
    if (!group) {
      group = { name: shared ? split.group : null, todos: [] }
      byKey.set(key, group)
      groups.push(group)
    }
    group.todos.push({ todo, title: shared ? split.title : todo.title })
  }
  return groups
}
