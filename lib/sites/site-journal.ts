// A SPACE WEBSITE'S JOURNAL (LIVE-3883). The Library role block on a Space website draws the Space's own published
// writing, and each piece opens on the site at `/journal/<slug>`, so a reader never leaves for Frequency.
//
// WHAT A JOURNAL ENTRY IS. A Space has no blog table in use (space_updates was retired by owner ruling, LIVE-062), so
// the journal is made from content the Space already publishes:
//   post      a team ANNOUNCEMENT on the Space's Community wall (posts.post_type = 'announcement'), read as an
//             anonymous visitor through space_wall_feed, so the site shows only what a stranger may read. Its first
//             line is the title, the rest is the piece, its first photo the picture.
//   journey   a published Journey of the Space. It is done with an account, so the site page is its summary and
//             the sign-in door.
//   practice  a published Practice of the Space, the same way.
// Member posts on the wall are never journal entries: only the team's announcements are the Space's own voice.
//
// PURE: no React, no database. The server half is lib/sites/site-journal-load.ts.

import type { SpacePracticesData } from '@/lib/spaces/content-data'

/** The site path segment the journal's reading pages hang off: `/journal/<slug>`. */
export const SITE_JOURNAL_PATH = 'journal'

/** The wall row as much of it as the journal reads (space_wall_feed). */
export interface SiteJournalWallRow {
  id: string
  body: string | null
  post_type: string
  created_at: string
  media_urls?: string[] | null
}

export interface SiteJournalEntry {
  /** The reading page's slug under `/journal/`: lowercase letters, digits and hyphens only. */
  slug: string
  kind: 'post' | 'journey' | 'practice'
  /** The card's small caps line: "Journal", a Journey's own category, "Journey" or "Practice". */
  category: string
  title: string
  excerpt: string
  /** "3 min read" on a post, "12 on it" on a Journey people have started, else ''. */
  meta: string
  image: string | null
  /** "August 2025" on a post, else ''. */
  date: string
  iso: string | null
  /** A post's paragraphs after its title. Empty on a Journey or a Practice, whose words are the excerpt. */
  paragraphs: string[]
  /** Where the piece lives in the app, for a signed-in member: a Journey or a Practice. Null on a post. */
  appPath: string | null
}

/** One row as the Library role block reads it off `metadata.space.journal`: words only, the link site-relative. */
export interface SiteJournalRow {
  title: string
  kind: string
  meta: string
  excerpt: string
  image: string
  href: string
}

export interface SiteJournalInput {
  /** The wall as an anonymous reader sees it, or null when nobody outside may read it. */
  wall: readonly SiteJournalWallRow[] | null
  /** The Space's published Journeys and Practices, or null when both functions are off. */
  practices: SpacePracticesData | null
  switches: { journeys: boolean; practices: boolean }
}

const TITLE_MAX = 90
const EXCERPT_MAX = 180
const WORDS_PER_MINUTE = 220

const clean = (s: string) => s.replace(/\s+/g, ' ').trim()

/** Cut at a word, never mid-word; the cut is marked with three dots. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  const at = cut.lastIndexOf(' ')
  return `${(at > max * 0.5 ? cut.slice(0, at) : cut).replace(/[\s,;:.]+$/, '')}...`
}

/** A URL slug from a title: lowercase words joined by hyphens, at most 60 characters. '' when nothing survives. */
export function journalSlugPart(title: string): string {
  return title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '')
}

/** "3 min read": the words at an easy reading pace, never under a minute. */
export function readTime(text: string): string {
  const words = clean(text).split(' ').filter(Boolean).length
  return `${Math.max(1, Math.round(words / WORDS_PER_MINUTE))} min read`
}

const monthYear = (iso: string): string => {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

/** A wall announcement's title and paragraphs. A short first line followed by more words is the title; a post that is
 *  one run of words is titled by its opening, and keeps every word as its body. */
export function splitAnnouncement(body: string): { title: string; paragraphs: string[] } {
  const lines = body.replace(/\r\n?/g, '\n').split('\n')
  const first = lines.findIndex((l) => l.trim())
  if (first < 0) return { title: '', paragraphs: [] }
  const head = clean(lines[first])
  const rest = lines.slice(first + 1).join('\n')
  const paras = (t: string) => t.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)
  if (head.length <= TITLE_MAX && rest.trim()) return { title: head.replace(/[.:]$/, ''), paragraphs: paras(rest) }
  const sentence = /^(.{12,}?[.!?])(?:\s|$)/.exec(head)?.[1] ?? head
  return { title: clip(sentence.length <= TITLE_MAX ? sentence.replace(/[.]$/, '') : head, TITLE_MAX), paragraphs: paras(lines.slice(first).join('\n')) }
}

/** The team's announcements as journal posts, newest first. */
function postsFrom(wall: readonly SiteJournalWallRow[]): SiteJournalEntry[] {
  return wall
    .filter((r) => r.post_type === 'announcement' && (r.body ?? '').trim() && /^[0-9a-f-]{36}$/.test(r.id))
    .slice()
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((r) => {
      const { title, paragraphs } = splitAnnouncement(r.body ?? '')
      const text = paragraphs.join(' ')
      const part = journalSlugPart(title)
      return {
        slug: `${part ? `${part}-` : ''}${r.id.slice(0, 8)}`,
        kind: 'post' as const,
        category: 'Journal',
        title,
        excerpt: clip(clean(text), EXCERPT_MAX),
        meta: readTime(`${title} ${text}`),
        image: (r.media_urls ?? []).find((u) => typeof u === 'string' && /^https:\/\//.test(u)) ?? null,
        date: monthYear(r.created_at),
        iso: r.created_at,
        paragraphs,
        appPath: null,
      }
    })
    .filter((e) => e.title)
}

/** PURE: every journal entry of a Space, the team's posts first (newest first), then its Journeys, then its Practices.
 *  A slug is unique in the list: a later entry whose slug is taken is dropped, so one address is one piece. */
export function siteJournalFrom(input: SiteJournalInput): SiteJournalEntry[] {
  const posts = input.wall ? postsFrom(input.wall) : []
  const journeys: SiteJournalEntry[] = (input.switches.journeys ? input.practices?.journeys ?? [] : []).map((j) => ({
    slug: `journey-${journalSlugPart(j.slug)}`,
    kind: 'journey',
    category: (j.category ?? '').trim() || 'Journey',
    title: j.title.trim(),
    excerpt: clean(j.summary ?? ''),
    meta: j.adoptCount > 0 ? `${j.adoptCount} on it` : '',
    image: null,
    date: '',
    iso: null,
    paragraphs: [],
    appPath: `/journeys/${j.slug}`,
  }))
  const practices: SiteJournalEntry[] = (input.switches.practices ? input.practices?.practices ?? [] : []).map((p) => ({
    slug: `practice-${journalSlugPart(p.slug || p.id)}`,
    kind: 'practice',
    category: 'Practice',
    title: p.title.trim(),
    excerpt: clean(p.summary ?? ''),
    meta: '',
    image: null,
    date: '',
    iso: null,
    paragraphs: [],
    appPath: `/practices/${p.id}`,
  }))
  const seen = new Set<string>()
  return [...posts, ...journeys, ...practices].filter((e) => {
    if (!e.title || !/^[a-z0-9][a-z0-9-]*$/.test(e.slug) || seen.has(e.slug)) return false
    seen.add(e.slug)
    return true
  })
}

/** The rows the Library block draws: each links to its reading page on the site. */
export function siteJournalRows(entries: readonly SiteJournalEntry[], limit = 12): SiteJournalRow[] {
  return entries.slice(0, limit).map((e) => ({
    title: e.title,
    kind: e.category,
    meta: [e.meta, e.date].filter(Boolean).join(' · '),
    excerpt: e.excerpt,
    image: e.image ?? '',
    href: `/${SITE_JOURNAL_PATH}/${e.slug}`,
  }))
}

/** Does this doc (a page doc or a block list) carry a Library role block? The journal read runs only then. */
export function docHasLibraryRole(doc: unknown): boolean {
  return /"type":"RoleLibrary"/.test(JSON.stringify(doc ?? null))
}

/** The rows as a block reads them off `metadata.space.journal`, or [] when the render attached none (the editor
 *  canvas, a preview): the block then keeps the owner's own rows. */
export function readSiteJournalRows(space: unknown): SiteJournalRow[] {
  const rows = (space as { journal?: { rows?: unknown } } | undefined)?.journal?.rows
  if (!Array.isArray(rows)) return []
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  return rows
    .filter((r): r is Record<string, unknown> => !!r && typeof r === 'object' && !!s((r as { title?: unknown }).title).trim())
    .map((r) => ({ title: s(r.title), kind: s(r.kind), meta: s(r.meta), excerpt: s(r.excerpt), image: s(r.image), href: s(r.href) }))
}
