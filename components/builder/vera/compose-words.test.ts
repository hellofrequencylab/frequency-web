import { describe, expect, it } from 'vitest'
import { config } from '@/lib/page-editor/config'
import type { Config, Data } from '@/lib/page-editor/types'
import { validWebsiteSnapshot } from '@/lib/sites/editor/state'
import { composeWords } from './compose-words'

const doc: Data = { root: { props: {} }, content: [] }
const words = { title: 'My *exact* heading', lead: 'A line about us.', story: 'Here we are.\n\nNow what?', invite: 'Come along', button: 'Next', page: 'next' }
const build = (patch = {}, current = doc, registry = config) => composeWords(current, registry, 'NewWorld', ['next'], { ...words, ...patch }, 'bold')
describe('Vera local authoring', () => {
  it.each(['theme', 'quiet', 'bold'] as const)('compares the same words in %s without importing any sample copy', layout => {
    const preview = composeWords(doc, config, 'NewWorld', ['next'], words, layout)
    if ('error' in preview) throw Error(preview.error)
    expect(doc.content).toEqual([])
    const { content } = preview.doc
    expect(content.map(b => b.type)).toEqual(['RoleHero', 'RoleStory', 'RoleCta'])
    expect(content[0].props.title).toBe(words.title)
    expect(content[0].props.variant).toBe(({ theme: undefined, quiet: 'center', bold: 'glow' })[layout])
    expect(content[1].props.items).toEqual([{ text: 'Here we are.' }, { text: 'Now what?' }])
    expect(content[2].props.primaryHref).toBe('~/next')
    for (const { props } of content) {
      expect(props).not.toHaveProperty('sample')
      expect(props).not.toHaveProperty('secondaryLabel')
      expect(props).not.toHaveProperty('eyebrow')
      expect(props).not.toHaveProperty('quote')
    }
    const home = { slug: 'home', label: 'Home', doc: preview.doc, seo: { title: '', description: '' }, comments: [] }
    expect(validWebsiteSnapshot({ theme: 'NewWorld', pages: [home, { ...home, slug: 'next', doc }] })).toBe(true)
  })
  it('leaves existing sections in place, adding only the requested statement', () => {
    const old = { type: 'RoleHero', props: { id: 'old', title: 'Keep me' } }
    const preview = build({ story: '', invite: '', button: '', page: '', style: 'bad', primaryHref: 'bad' }, { ...doc, content: [old] })
    if ('error' in preview) throw Error(preview.error)
    expect(preview.doc.content[0]).toBe(old)
    expect(preview.doc.content[1].type).toBe('RoleStatement')
    expect(preview.changed).toBe(1)
    expect(JSON.stringify(preview)).not.toContain('bad')
  })
  it('leaves the entire page untouched if the last section is unavailable', () => {
    const components = { ...config.components }
    delete (components as Record<string, unknown>).RoleCta
    expect(build({}, doc, { ...config, components } as Config)).toHaveProperty('error')
    expect(doc.content).toEqual([])
  })
  it.each([{ title: ' ' }, { story: 'p\n'.repeat(6) }, { story: 'x'.repeat(321) }, { invite: '' }, { page: 'missing' }, { page: 'https://example.org' }, { button: ' ' }])('rejects an incomplete or unsafe outline %o', fields => {
    expect(build(fields)).toHaveProperty('error')
  })
})
