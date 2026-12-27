import 'server-only'
// EMAIL SETTINGS (EMAIL-155, plan 3.6): one read for the Settings view. The kill switch, plus how many
// scheduled emails and switched-on sequences turning it off would stop. Existing fail-safe loaders only; the
// page that renders it is gated on managing the Space.

import { isSpaceEmailEnabled } from '@/lib/spaces/email-toggle'
import { listSpaceCampaigns } from '@/lib/spaces/campaigns'
import { listSpaceSequences } from '@/lib/spaces/automation'

export interface EmailSettings {
  emailOn: boolean
  scheduled: number
  sequences: number
}

export async function loadEmailSettings(spaceId: string): Promise<EmailSettings> {
  const [emailOn, campaigns, sequences] = await Promise.all([
    isSpaceEmailEnabled(spaceId),
    listSpaceCampaigns(spaceId),
    listSpaceSequences(spaceId),
  ])
  return {
    emailOn,
    scheduled: campaigns.filter((c) => c.status === 'scheduled').length,
    sequences: sequences.filter((s) => s.enabled).length,
  }
}
