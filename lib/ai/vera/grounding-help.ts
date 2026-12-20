import 'server-only'
import { guideRevision } from './article-review'
import { retrieveHelpChunks } from '@/lib/ai/help-rag'
import { getAllArticles, getSearchIndex, helpHref } from '@/lib/help/content'
import { searchHelp } from '@/lib/help/search'
import { asEvidence, relevance, safeKey, type ReadContext } from './grounding'

// Use one bounded embedding request (the local help index). No generation,
// contact data, new paid model, transcript storage or approval side effects.
export async function searchPublishedHelp(query: string, ctx: ReadContext): Promise<string> {
  if (query.length < 2 || /@|https?:\/\/|\d{6,}/i.test(query)) {
    return 'Ask for just the feature or task, without contact details.'
  }
  const [chunks, index, articles] = await Promise.all([
    retrieveHelpChunks(query, { minSimilarity: 0.35, matchCount: 5 }),
    getSearchIndex(),
    getAllArticles(),
  ])
  // A removed article can survive in the embedding table. Both search paths
  // must agree with the current published set. Quote only the current body.
  const hits = searchHelp(index, query, 3)
  const candidates = new Set([...hits.map(hit => hit.href), ...chunks.map(chunk => helpHref(chunk.category, chunk.slug))])
  const matches = []
  for (const href of candidates) {
    const article = articles.find(a => helpHref(a.category, a.slug) === href)
    if (!article || !safeKey(article.slug) || !safeKey(article.category)) continue
    const heading = chunks.find(c => helpHref(c.category, c.slug) === href)?.heading ?? ''
    const sections = article.body.split(/\n(?=## )/).map(section => section.trim()).filter(Boolean)
    const score = (s: string) => relevance(query, s.split('\n')[0], s) + Number(!!heading && s.includes(heading))
    const excerpt = sections.sort((a,b) => score(b) - score(a))[0]?.slice(0, 1300)
    if (!excerpt) continue
    matches.push({ title: article.title, excerpt })
    ctx.cite?.({ label: article.title, href })
    ctx.citeGuide?.(href, guideRevision(article))
    if (matches.length === 2) break
  }
  if (!matches.length) {
    ctx.cite?.({ label: 'Search help', href: '/help' })
    return 'No verified guide. Say you could not verify this. Offer Help or Message support.'
  }
  return asEvidence(matches)
}
