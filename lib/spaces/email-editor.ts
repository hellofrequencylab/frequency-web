import 'server-only'

// THE EMAIL EDITOR'S READ (EMAIL-192). One email as the editor opens it: its envelope, its look, who it goes to and
// its blocks. A designed email opens as stored; an older plain email (its words in `campaigns.body`) opens as one
// Text block per paragraph, and its first save moves the words into blocks. Only a draft or a failed email opens
// for writing; anything else reads as `editable: false` so the page can say why. Every read is editor gated.

import { loadSpaceEmailDraft } from '@/lib/spaces/email-drafts'
import { getSpaceCampaignLook, loadEditableSpaceCampaign } from '@/lib/spaces/campaigns'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'
import type { AudienceFilter } from '@/lib/spaces/audiences'
import type { CampaignLook } from '@/lib/spaces/campaign-look'
import { blocksFromText, editorBlocks, type EditorBlock } from '@/lib/spaces/email-editor-core'

export interface EditorEmail {
  id: string
  subject: string
  preheader: string
  look: CampaignLook
  blocks: EditorBlock[]
  bench: EditorBlock[]
  filter: AudienceFilter
  editable: boolean
  status: string
}

export async function loadEmailForEditor(spaceId: string, id: string): Promise<EditorEmail | null> {
  const draft = await loadSpaceEmailDraft(spaceId, id)
  if (!draft) return null
  const [plain, look] = await Promise.all([loadEditableSpaceCampaign(spaceId, id), getSpaceCampaignLook(spaceId, id)])
  const body = (plain?.body ?? '').trim()
  const doc = draft.nodeLayout ?? upgradeLayout(draft.layout)
  const blocks = body ? blocksFromText(body) : editorBlocks(doc)
  return {
    id: draft.id,
    subject: draft.subject,
    preheader: draft.preheader,
    look,
    blocks,
    bench: body ? [] : (doc?.bench ?? []),
    filter: plain?.filter ?? {},
    editable: plain !== null,
    status: draft.context.status,
  }
}
