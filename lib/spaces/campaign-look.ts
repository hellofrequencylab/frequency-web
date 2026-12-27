// The two looks a Space email can wear (EMAIL-168, screens D3 / P4 "Plain or Theme"). Theme is the Space's
// brand frame (lib/email-studio/shell.ts). Plain is a personal note: same words, no frame, same legal footer
// and one-click unsubscribe. Stored on campaigns.look. PURE and client safe.

export type CampaignLook = 'theme' | 'plain'

export const CAMPAIGN_LOOKS: readonly { value: CampaignLook; label: string }[] = [
  { value: 'theme', label: 'Theme' },
  { value: 'plain', label: 'Plain' },
]

/** Anything that is not exactly 'plain' reads as the Theme look, so an unknown value never drops the frame. */
export function normalizeCampaignLook(v: unknown): CampaignLook {
  return v === 'plain' ? 'plain' : 'theme'
}
