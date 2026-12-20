import { createHash } from 'node:crypto'
import type { HelpArticle } from '@/lib/help/content'

type Guide = Pick<HelpArticle, 'category' | 'slug' | 'title' | 'body'>
const digest = (a: string, b: string) =>
  createHash('sha256').update(JSON.stringify([a, b])).digest('hex').slice(0, 20)

// Separate stable guide identity from copy revision. Only public help has a
// fingerprint. Never derive these from a prompt, reply, member, or Space.
export function guideRevision(article: Guide): string {
  return digest(article.category, article.slug) + '.' + digest(article.title, article.body)
}

const revisionPattern = /^[a-f0-9]{20}\.[a-f0-9]{20}$/
function uniqueRefs(refs: unknown): string[] {
  if (!Array.isArray(refs) || refs.length > 6) return []
  return Array.from(new Set(refs.filter((r): r is string =>
    typeof r === 'string' && revisionPattern.test(r))))
}

// Recompute from published files. Never trust the browser with analytics
// properties or attribute an older answer to a newly published revision.
export function verifiedRevisions(refs: unknown, published: Guide[]): string[] {
  const requested = new Set(uniqueRefs(refs))
  if (!requested.size) return []
  return published.map(guideRevision).filter(ref => requested.has(ref))
}

export function guideIssues(rows: { props: unknown }[], published: Guide[]) {
  const known = new Map(published.map(a => [digest(a.category, a.slug), a]))
  const counts = new Map<string, number>()
  for (const row of rows) {
    const p = row.props as { result?: unknown; guides?: unknown } | null
    if (p?.result !== 'incorrect' && p?.result !== 'outdated') continue
    for (const ref of uniqueRefs(p.guides)) counts.set(ref, (counts.get(ref) ?? 0) + 1)
  }
  return Array.from(counts, ([ref, count]) => {
    const [id, revision] = ref.split('.')
    const article = known.get(id)
    return { ref, count, revision, title: article?.title ?? 'Retired guide',
      current: !!article && guideRevision(article) === ref }
  }).sort((a, b) => b.count - a.count)
}
