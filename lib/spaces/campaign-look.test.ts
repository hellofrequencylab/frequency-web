import { describe, expect, it } from 'vitest'
import { normalizeCampaignLook } from './campaign-look'
import { renderCampaignHtml } from './campaign-html'

describe('campaign look (EMAIL-168)', () => {
  it('reads anything that is not plain as the Theme look', () => {
    expect(normalizeCampaignLook('plain')).toBe('plain')
    expect(normalizeCampaignLook('theme')).toBe('theme')
    expect(normalizeCampaignLook('designed')).toBe('theme')
    expect(normalizeCampaignLook(null)).toBe('theme')
  })

  it('Plain drops the brand frame and keeps the footer and unsubscribe', () => {
    const theme = renderCampaignHtml('Hello there.\n\nSee you Sunday.')
    const plain = renderCampaignHtml('Hello there.\n\nSee you Sunday.', { look: 'plain' })
    expect(theme).toContain('data-fq="fq-card"')
    expect(plain).not.toContain('data-fq="fq-card"')
    expect(plain).not.toContain('data-fq="fq-head"')
    expect(plain).not.toContain('data-fq="fq-hero"')
    expect(plain).toContain('See you Sunday.')
    expect(plain).toContain('%%SPACE_UNSUBSCRIBE_URL%%')
    // The legal footer is the same builder on both looks.
    const foot = (html: string) => html.slice(html.lastIndexOf('<tr><td>'))
    expect(foot(plain)).toBe(foot(theme))
  })
})
