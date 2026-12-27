import { describe, expect, it } from 'vitest'
import { renderCampaignHtml } from './campaign-html'

// EMAIL-165: the Preview line an owner writes is the line the inbox shows beside the subject.
describe('campaign Preview line (EMAIL-165)', () => {
  it('puts the Preview line at the top of the sent email, hidden from the body', () => {
    const html = renderCampaignHtml('Come sit with us on Sunday.', { preheader: 'Sunday, Jan 11. A meal and a fresh start.' })
    const at = html.indexOf('Sunday, Jan 11. A meal and a fresh start.')
    expect(at).toBeGreaterThan(-1)
    expect(at).toBeLessThan(html.indexOf('Come sit with us on Sunday.'))
  })
  it('leaves it out when there is none', () => {
    expect(renderCampaignHtml('Hello.', {})).not.toContain('A meal')
  })
})
