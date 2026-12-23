import type { ContentItem } from '@/lib/page-editor/types'
import { siteLocalHref, type SiteLinkMap } from '@/lib/sites/house-theme'
import { cleanSectionAnchor, type WebsiteSnapshot } from './state'

type Page = WebsiteSnapshot['pages'][number]
type Block = { id: string; type: string; preview: string; index: number; content: ContentItem; layout: unknown }

function blockMap(page?: Page) {
  const result = new Map<string, Block>()
  page?.doc.content.forEach((content, index) => {
    const id = content.props.id ?? String(index)
    const layout = page.doc.root.props?.websiteLayout?.[id]
    const text = Object.entries(content.props)
      .filter(([key, value]) => /title|heading|body|description|caption|label|subtitle|text/i.test(key) && typeof value === 'string')
      .map(([, value]) => String(value).trim()).filter(Boolean).join(' · ')
    result.set(id, { id, type: content.type, preview: text.slice(0, 220), index, content, layout })
  })
  return result
}

export function sectionChanges(draft: WebsiteSnapshot, prior: WebsiteSnapshot | null) {
  const pages = new Map(prior?.pages.map(page => [page.slug, page]))
  const slugs = new Set([...draft.pages.map(page => page.slug), ...pages.keys()])
  return Array.from(slugs).flatMap(slug => {
    const page = draft.pages.find(item => item.slug === slug)
    const old = pages.get(slug)
    const before = blockMap(old)
    const after = blockMap(page)
    return Array.from(new Set([...after.keys(), ...before.keys()])).flatMap(id => {
      const a = before.get(id)
      const b = after.get(id)
      const label = page?.label ?? old?.label ?? slug
      const change = !a ? 'Added' : !b ? 'Removed' :
        JSON.stringify(a.content) !== JSON.stringify(b.content) ? 'Edited' :
        JSON.stringify(a.layout) !== JSON.stringify(b.layout) ? 'Restyled' :
        a.index !== b.index ? 'Moved' : null
      if (!change) return []
      return [{ slug, label, id, change, a, b }]
    })
  })
}

// Check the draft's own routes using the published renderer's resolver. Never
// fetch an external URL, follow a redirect or log a URL that may contain a token.
export function checkDraftLinks(draft: WebsiteSnapshot, links: SiteLinkMap, host: string) {
  const routes = { ...links, pages: draft.pages.map(page => page.slug) }
  const failures: { page: string; label: string; id: string; field: string; why: string }[] = []
  const anchors = new Map(draft.pages.map(page => [page.slug, new Set(page.doc.content.map(item =>
    cleanSectionAnchor(page.doc.root.props?.websiteLayout?.[item.props.id ?? '']?.desktop?.anchor)).filter(Boolean))]))
  let checked = 0
  function reason(raw: string, page: string): string | null {
    const link = raw.trim()
    if (!link) return null
    checked++
    if (/^mailto:[^?\s]+@[^?\s]+|^tel:[+0-9][0-9+(). -]*$/i.test(link)) return null
    if (/^https?:\/\//i.test(link)) {
      try {
        const parsed = new URL(link)
        if (parsed.username || parsed.password) return 'Remove embedded credentials'
        if (parsed.hostname !== host && parsed.origin !== links.origin) return null
        return checkPath(parsed.pathname + parsed.hash, page)
      } catch { return 'Correct the web address' }
    }
    return checkPath(link, page)
  }
  function checkPath(link: string, page: string) {
    if (/^\/\/|[\\\s]|%(?![\da-f]{2})/i.test(link)) return 'Correct the address'
    const [path, fragment] = link.split('#')
    const base = path.split('?')[0].replace(/\/$/, '')
    const relative = link.startsWith('~/') ? '/spaces/' + links.slug + '/' + link.slice(2) : link
    if (link.startsWith('#')) {
      return fragment && anchors.get(page)?.has(fragment) ? null : 'Check this section anchor'
    }
    const own = '/spaces/' + links.slug
    const key = base.startsWith('~/') ? base.slice(2) : base.startsWith(own + '/') ? base.slice(own.length + 1) : base.slice(1)
    if (base === '' && link.startsWith('/') || link === '~/' || base === own) return null
    if ((link.startsWith('/') || link.startsWith('~/')) && routes.pages.includes(key)) {
      return fragment && !anchors.get(key)?.has(fragment) ? 'Check the destination section' : null
    }
    if (siteLocalHref(relative, routes)) return null
    if (/^\/(contact|book)\/?(?:[?#]|$)/.test(link) && siteLocalHref(own + link, routes)) return null
    return 'Check the destination page or address'
  }
  function visit(value: unknown, page: Page, id: string, field = '') {
    if (Array.isArray(value)) {
      value.forEach((child, index) => visit(child, page, id, field + ' ' + (index + 1)))
    } else if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) {
        const label = field ? field + ' · ' + key : key
        if (typeof child === 'string' && /(?:href|linkUrl|buttonUrl|ctaUrl|link)$/i.test(key)) {
          const why = reason(child, page.slug)
          if (why) failures.push({ page: page.slug, label: page.label, id, field: label, why })
        } else if (typeof child === 'object') visit(child, page, id, label)
      }
    }
  }
  for (const page of draft.pages) {
    for (const block of page.doc.content) visit(block.props, page, block.props.id ?? '', block.type)
  }
  if (draft.chrome?.cta && draft.pages.length) visit(draft.chrome.cta, draft.pages[0], '', 'Site header')
  return { failures, checked }
}
