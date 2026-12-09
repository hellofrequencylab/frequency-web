// The member app's real page routes, read from app/(main) (SCAN-1596). Shared by the generator
// (scripts/gen-member-routes.mjs) and the test that holds the committed list to the tree.
import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const isGroup = (name) => /^\(.+\)$/.test(name) && !/^\(\.+\)/.test(name)
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function segmentPattern(segment) {
  if (/^\[\[\.\.\..+\]\]$/.test(segment)) return '(?:/.+)?'
  if (/^\[\.\.\..+\]$/.test(segment)) return '/.+'
  if (/^\[.+\]$/.test(segment)) return '/[^/]+'
  return '/' + esc(segment)
}

function walk(dir, segments, out) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const name = entry.name
    if (entry.isDirectory()) {
      if (name.startsWith('_') || name.startsWith('@') || /^\(\.+\)/.test(name)) continue
      walk(join(dir, name), isGroup(name) ? segments : [...segments, name], out)
    } else if (/^page\.(tsx|ts|jsx|js)$/.test(name)) {
      // The group's own catch-all is the static not-found route, never a member page.
      if (segments.length === 1 && /^\[\.\.\..+\]$/.test(segments[0])) continue
      out.add('^' + (segments.map(segmentPattern).join('') || '/') + '$')
    }
  }
}

/** Sorted regex sources, one per page under app/(main). */
export function memberRoutePatterns(appDir) {
  const out = new Set()
  walk(join(appDir, '(main)'), [], out)
  return [...out].sort()
}
