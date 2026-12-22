import { beforeEach, describe, expect, it, vi } from 'vitest'

// LIVE-4636: Vera's questions-only block coach on the selected website section. The fields come from the block's own
// Puck field list on the server; sample words count as empty; the action is dark, owner-only and spends through the
// one coach seam (coachNewBlock). Every model call is mocked.
const mocks = vi.hoisted(() => ({ on: true, auth: true as boolean, coach: vi.fn(), grounding: vi.fn() }))
vi.mock('@/lib/env/string', async (importOriginal) => ({ ...(await importOriginal<typeof import('@/lib/env/string')>()), envFlag: (name: string) => name === 'EDITOR_CANVAS' && mocks.on }))
vi.mock('./authorization', () => ({ authorizeWebsiteEditor: async () => (mocks.auth ? { space: { id: 'space-1', slug: 'hearts' }, profileId: 'owner-1', preferences: {}, db: {} } : null) }))
vi.mock('@/lib/ai/vera/block-coach', () => ({ coachNewBlock: mocks.coach }))
vi.mock('@/lib/ai/space-grounding', () => ({ loadSpaceGrounding: mocks.grounding }))
vi.mock('@/lib/page-editor/config', () => ({
  config: {
    components: {
      Hero: {
        label: 'Hero', render: () => null,
        fields: { title: { type: 'text', label: 'Headline' }, body: { type: 'textarea' }, href: { type: 'select' }, items: { type: 'array' } },
        defaultProps: { title: 'Your headline here', body: '' },
      },
      Spacer: { label: 'Spacer', render: () => null, fields: { size: { type: 'number' } } },
    },
  },
}))
import { websiteCoachFields, websiteCoachValues } from './vera-block-coach'
import { askVeraAboutWebsiteBlock } from './actions'
import { config } from '@/lib/page-editor/config'

describe('the rule for coaching a website section', () => {
  it('asks only about top-level text and textarea fields, labelled as the inspector labels them', () => {
    expect(websiteCoachFields(config, 'Hero')).toEqual([
      { key: 'title', label: 'Headline', type: 'text' },
      { key: 'body', label: 'body', type: 'textarea' },
    ])
    expect(websiteCoachFields(config, 'Spacer')).toEqual([])
    expect(websiteCoachFields(config, 'toString')).toEqual([])
    expect(websiteCoachFields(config, 'Nope')).toEqual([])
  })
  it('reads sample words as empty and drops anything that is not a coach field', () => {
    const fields = websiteCoachFields(config, 'Hero')
    expect(websiteCoachValues({ title: ' Your headline here ', body: 'Mine', href: '/x', extra: 'y' }, fields, config.components.Hero.defaultProps)).toEqual({ title: '', body: 'Mine' })
    expect(websiteCoachValues(['x'], fields)).toEqual({})
    expect(websiteCoachValues({ title: 'a'.repeat(900) }, fields).title).toHaveLength(400)
  })
})

describe('askVeraAboutWebsiteBlock', () => {
  beforeEach(() => {
    mocks.on = true; mocks.auth = true
    mocks.coach.mockReset().mockResolvedValue({ questions: [], source: 'fallback', blockType: 'Hero' })
    mocks.grounding.mockReset().mockResolvedValue({ about: 'We host retreats', offerings: [] })
  })
  it('coaches a just-added section with its sample words through the one coach seam, fields fixed on the server', async () => {
    const result = await askVeraAboutWebsiteBlock('hearts.example', { trigger: 'block-created', blockType: 'Hero', values: { title: 'Your headline here', body: '' } })
    expect(result).toMatchObject({ blockType: 'Hero' })
    expect(mocks.coach).toHaveBeenCalledWith({
      blockType: 'Hero',
      fields: [{ key: 'title', label: 'Headline', type: 'text' }, { key: 'body', label: 'body', type: 'textarea' }],
      values: { title: '', body: '' },
      profileId: 'owner-1', spaceId: 'space-1',
      grounding: { about: 'We host retreats', offerings: [] },
    })
  })
  it('keeps quiet at creation once the owner has words in a field, but answers Ask Vera', async () => {
    expect(await askVeraAboutWebsiteBlock('hearts.example', { trigger: 'block-created', blockType: 'Hero', values: { title: 'Retreats in the hills' } })).toBeNull()
    expect(mocks.coach).not.toHaveBeenCalled()
    await askVeraAboutWebsiteBlock('hearts.example', { trigger: 'asked', blockType: 'Hero', values: { title: 'Retreats in the hills' } })
    expect(mocks.coach).toHaveBeenCalledTimes(1)
  })
  it.each([
    ['the switch is off', () => { mocks.on = false }, { trigger: 'asked', blockType: 'Hero', values: {} }],
    ['the editor is not authorised', () => { mocks.auth = false }, { trigger: 'asked', blockType: 'Hero', values: {} }],
    ['the trigger is an edit', () => {}, { trigger: 'edit', blockType: 'Hero', values: {} }],
    ['the block is unknown', () => {}, { trigger: 'asked', blockType: 'Unknown', values: {} }],
    ['the block has no word fields', () => {}, { trigger: 'asked', blockType: 'Spacer', values: {} }],
  ])('says and spends nothing when %s', async (_label, arrange, input) => {
    arrange()
    expect(await askVeraAboutWebsiteBlock('hearts.example', input)).toBeNull()
    expect(mocks.coach).not.toHaveBeenCalled()
  })
})
