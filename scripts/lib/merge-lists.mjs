// HYG-273. Three-way merge of a ONE-LINE list conflict, token by token.
//
// Why: the theme registries are one-line lists (RETIRED_FROM_PICKERS, WEBSITE_THEMES_LIVE, the ThemeFeatureId
// union, MORE_PRIVATE_LAYOUT_PREFIXES, `id === 'a' || id === 'b'` chains). Dozens of probes read them with
// `[^\n]*`, so they must stay on one line. Two theme branches that each add their own id to the same line
// conflict on every merge, and hand resolutions dropped entries or re-added removed ones (2026-12-17: seven
// theme threads, every open PR dirty). Git merges by line; this merges by token inside the line, using the
// merge base, so an id one side removed stays removed and an id either side added is kept.
//
// mergeLine(base, ours, theirs) returns the merged line, or null when the two sides changed the same tokens
// (a real conflict a person must read). Two insertions at the same spot are both kept, ours first.
// resolveText also stacks two whole blocks added at the same spot (two new record entries), ours first.

// A token carries the whitespace in front of it, so an added `, 'x'` is one unbroken run of tokens on either side.
const TOKEN = /\s*(?:'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\\n]|\\.)*`|[\w$-]+|\|\||&&|[^\s\w])|\s+$/g

export const tokenize = (line) => line.match(TOKEN) ?? []

/** Edits turning `a` into `b`: [{ start, end, insert }] over `a`'s indexes, from a longest common subsequence. */
function edits(a, b) {
  const n = a.length
  const m = b.length
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1])
  const out = []
  let i = 0
  let j = 0
  let cur = null
  const flush = () => {
    if (cur) out.push(cur)
    cur = null
  }
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      flush()
      i++
      j++
    } else if (j < m && (i === n || dp[i][j + 1] >= dp[i + 1][j])) {
      cur ??= { start: i, end: i, insert: [] }
      cur.insert.push(b[j++])
    } else {
      cur ??= { start: i, end: i, insert: [] }
      cur.end = ++i
    }
  }
  flush()
  return out
}

const same = (x, y) => x.start === y.start && x.end === y.end && x.insert.join('') === y.insert.join('')
const overlaps = (x, y) => {
  if (x.start === x.end && y.start === y.end) return false // two insertions: both kept
  if (x.start === x.end) return x.start > y.start && x.start < y.end
  if (y.start === y.end) return y.start > x.start && y.start < x.end
  return x.start < y.end && y.start < x.end
}

export function mergeLine(base, ours, theirs) {
  const b = tokenize(base)
  const eo = edits(b, tokenize(ours))
  const et = edits(b, tokenize(theirs))
  for (const x of eo) for (const y of et) if (!same(x, y) && overlaps(x, y)) return null
  const all = [...eo.map((e) => ({ ...e, side: 0 })), ...et.filter((y) => !eo.some((x) => same(x, y))).map((e) => ({ ...e, side: 1 }))]
  // Apply from the end so earlier indexes stay valid. At one spot: a replacement before an insertion,
  // and ours before theirs (a later splice at the same index lands in front, so theirs is applied first).
  all.sort((x, y) => y.start - x.start || (y.end - y.start) - (x.end - x.start) || y.side - x.side)
  const out = [...b]
  for (const e of all) out.splice(e.start, e.end - e.start, ...e.insert)
  return out.join('')
}

const HUNK = /^<{7}[^\n]*\n((?:(?!^\|{7})[^\n]*\n)*?)^\|{7}[^\n]*\n((?:(?!^={7}\n)[^\n]*\n)*?)^={7}\n((?:(?!^>{7})[^\n]*\n)*?)^>{7}[^\n]*\n/gm

const STRINGS = /'(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`|\/\/[^\n]*/g
const depth = (lines) => {
  let d = 0
  for (const ch of lines.join('\n').replace(STRINGS, '')) d += '{[('.includes(ch) ? 1 : ')]}'.includes(ch) ? -1 : 0
  return d
}

/** Two sides each ADDED a block at the same spot (an entry in a record, a case in a list): git cut the lines the
 *  two blocks end with out of the hunk, so the blocks are only whole with the first k lines after it. Keep ours,
 *  then those k lines, then theirs, when one k closes both blocks' brackets. */
function stackBlocks(ours, theirs, after) {
  for (let k = 0; k <= Math.min(after.length, 12); k++) {
    const tail = after.slice(0, k)
    if (depth([...ours, ...tail]) === 0 && depth([...theirs, ...tail]) === 0) return [...ours, ...tail, ...theirs]
  }
  return null
}

/** Resolve the diff3 hunks a person would resolve by keeping both sides: lists merged token by token against the base,
 *  against the base, and two blocks added at the same spot stacked ours first. Returns { text, resolved, left }. */
export function resolveText(text) {
  let resolved = 0
  let left = 0
  const out = text.replace(HUNK, (whole, ours, base, theirs, offset) => {
    const [o, b, t] = [ours, base, theirs].map((s) => s.split('\n').slice(0, -1))
    if (b.length && ours.length + base.length + theirs.length < 60000) {
      // Both sides edited the same lines (a list, a comment beside it): merge the hunk by token against the base.
      const merged = mergeLine(base, ours, theirs)
      if (merged !== null) {
        resolved++
        return merged
      }
    } else if (b.length === 0 && o.length && t.length) {
      const stacked = stackBlocks(o, t, text.slice(offset + whole.length).split('\n'))
      if (stacked) {
        resolved++
        return stacked.join('\n') + '\n'
      }
    }
    left++
    return whole
  })
  return { text: out, resolved, left }
}
