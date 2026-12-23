import type { SpaceCode } from './space-codes'
import { shortLinkUrl, appShortLinkUrl, withMedium } from './links'

export const BATCH_LIMIT = 25
export const MAX_PASTE = 60_000
type BatchRow = { title: string; targetUrl: string }
type FolderMap = Record<string, string>

// Support pasted spreadsheet columns and one-line CSV records. Never infer an
// extra column from a comma in a URL. Explicitly reject ambiguous CSV rows.
function split(line: string): string[] {
  if (line.includes('\t')) return line.split('\t').map(x => x.trim())
  if (line.includes(' | ')) return line.split(' | ').map(x => x.trim())
  const cols: string[] = []
  let quoted = false
  let field = ''
  for (let i = 0; i < line.length; i++) {
    const c = line[i]
    if (c === '"') {
      if (quoted && line[i + 1] === '"') { field += '"'; i++ }
      else quoted = !quoted
    } else if (c === ',' && !quoted) {
      cols.push(field.trim())
      field = ''
    } else field += c
  }
  return quoted ? [] : [...cols, field.trim()]
}

export function validDestination(target: string): boolean {
  if (!target || target.length > 2048 || /[\s\\]/.test(target) || target.startsWith('//')) return false
  if (!target.startsWith('/') && !/^https?:\/\//i.test(target)) return false
  try {
    const url = new URL(target, 'https://example.invalid')
    return !url.username && !url.password
  } catch {
    return false
  }
}

// The public host and the scanner's NFC host can both resolve the same code.
// Ignore query parameters and normalize percent-encoded path characters.
export function pointsToCode(target: string, slug: string): boolean {
  try {
    const resolved = new URL(target, appShortLinkUrl(slug))
    const path = decodeURIComponent(resolved.pathname).replace(/\/+$/, '')
    return [shortLinkUrl(slug), appShortLinkUrl(slug)].some(link => {
      const url = new URL(link)
      return url.hostname === resolved.hostname.replace(/\.$/, '') && url.pathname === path
    })
  } catch { return true }
}

export function parseCodeRows(text: string) {
  const rows: BatchRow[] = []
  const errors: string[] = []
  if (text.length > MAX_PASTE) return { rows, errors: ['Paste a smaller list.'] }
  const seen = new Set<string>()
  for (const [i, raw] of text.split(/\r?\n/).entries()) {
    if (!raw.trim()) continue
    const values = split(raw.trim())
    const [title, targetUrl] = values
    if (!rows.length && !errors.length && /^title$/i.test(title) && /^(url|link|destination)$/i.test(targetUrl)) continue
    const key = JSON.stringify([title?.toLowerCase(), targetUrl])
    if (values.length !== 2 || !title || title.length > 120 || !validDestination(targetUrl)) {
      errors.push('Line ' + (i + 1) + ' needs a title and one web address or site path.')
    } else if (seen.has(key)) errors.push('Line ' + (i + 1) + ' repeats an earlier code.')
    else {
      rows.push({ title, targetUrl })
      seen.add(key)
    }
    if (rows.length > BATCH_LIMIT) {
      errors.push('Create up to ' + BATCH_LIMIT + ' codes at once.')
      break
    }
  }
  return { rows, errors }
}

export function readFolders(value: string | null): FolderMap {
  try {
    const entries: unknown = JSON.parse(value || '{}')
    if (!entries || typeof entries !== 'object' || Array.isArray(entries)) return {}
    return Object.fromEntries(Object.entries(entries).filter(([k, v]) =>
      /^[a-zA-Z0-9-]{1,48}$/.test(k) && typeof v === 'string' && v.trim() && v.length <= 60,
    ))
  } catch { return {} }
}

function csvCell(input: string | number) {
  const text = String(input)
  const neutral = /^[\s]*[=+\-@]/.test(text) ? "'" + text : text
  return '"' + neutral.replaceAll('"', '""') + '"'
}

export function exportCodeList(codes: SpaceCode[], folders: FolderMap) {
  return [
    ['Title', 'Folder', 'Printed link', 'NFC link', 'Destination', 'Opens', 'Status'],
    ...codes.map(c => [
      c.title, folders[c.id] || '', shortLinkUrl(c.slug), withMedium(appShortLinkUrl(c.slug), 'nfc'),
      c.targetUrl ?? '', c.scanCount, c.active ? 'Active' : 'Paused',
    ]),
  ].map(row => row.map(csvCell).join(',')).join('\r\n')
}
