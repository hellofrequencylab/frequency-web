import { describe, it, expect } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { rolesComponents } from '@/components/page-editor/blocks/roles'
import { ROLES } from '@/lib/blocks/roles/roles'
import { docRecordingIds, readSiteRecording } from '@/lib/sites/site-recordings'

// LIVE-4933: the Recording role block plays one Airwaves recording on a website, in any theme. On a live site the site
// render resolved it as a stranger (metadata.space.recordings); on the editor canvas the gated island asks for itself.

const ID = '0b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e'
const links = { origin: 'https://frequency.example', slug: 'demo', siteBase: '', pages: ['home'], contactHref: null, bookHref: null, email: null }
const render = (props: Record<string, unknown>, metadata?: Record<string, unknown>) =>
  renderToStaticMarkup((rolesComponents[ROLES.recording.type].render as (p: unknown) => React.ReactElement)({ title: 'Listen', variant: '', ...props, puck: { metadata } }))
const site = (recordings: Record<string, unknown>) => ({ links, space: { spaceId: 's1', recordings } })

describe('Recording role block (LIVE-4933)', () => {
  it('asks the owner to pick a recording on the editor canvas, and draws nothing for a visitor until one is picked', () => {
    expect(render({ recordingId: '' })).toContain('Pick a recording to play it here.')
    expect(render({ recordingId: '' }, site({}))).toBe('')
  })

  it('plays a public recording from the media door on the app origin, in the role frame', () => {
    const html = render({ recordingId: ID }, site({ [ID]: { status: 'ok', recording: { id: ID, kind: 'audio', src: `/api/airwaves/media/${ID}/audio.mp3`, title: 'Evening sit' } } }))
    expect(html).toContain('data-role="recording"')
    expect(html).toContain('data-part="player"')
    expect(html).toContain(`src="https://frequency.example/api/airwaves/media/${ID}/audio.mp3"`)
  })

  it('shows a walled recording as its title and a locked note, never its file', () => {
    const html = render({ recordingId: ID }, site({ [ID]: { status: 'locked', title: 'Members sit', mediaKind: 'audio' } }))
    expect(html).toContain('Members sit')
    expect(html).toContain('Join this space to listen.')
    expect(html).not.toContain('/api/airwaves/media/')
  })

  it('draws nothing for a recording the site could not play', () => {
    expect(render({ recordingId: ID }, site({}))).toBe('')
  })

  it('is hidden in email, takes no legacy block, and is not a live-rows role', () => {
    expect(ROLES.recording.surfaces.email).toBe('hide')
    expect(ROLES.recording.replaces).toEqual([])
    expect(ROLES.recording.live).toBe(false)
  })
})

describe('site recordings', () => {
  it('reads each picked id once, in page order, from Recording blocks only', () => {
    const doc = { content: [
      { type: 'RoleRecording', props: { recordingId: ID.toUpperCase() } },
      { type: 'RoleGive', props: { recordingId: '1b6f1c2e-3d4a-4b5c-8d9e-0f1a2b3c4d5e' } },
      { type: 'RoleRecording', props: { recordingId: ID } },
      { type: 'RoleRecording', props: { recordingId: 'not-an-id' } },
    ] }
    expect(docRecordingIds(doc)).toEqual([ID])
    expect(docRecordingIds(null)).toEqual([])
  })

  it('tells nothing attached apart from a recording that cannot play', () => {
    expect(readSiteRecording({}, ID)).toBeUndefined()
    expect(readSiteRecording({ recordings: {} }, ID)).toBeNull()
    expect(readSiteRecording({ recordings: { [ID]: { status: 'locked', title: 'T', mediaKind: 'video' } } }, ID)?.status).toBe('locked')
  })
})
