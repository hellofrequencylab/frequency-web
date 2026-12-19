import { parseIntents, parsePlanHint, WIZARD_THEMES, type WizardPlan } from '@/lib/spaces/create-wizard'
import { isSafeSlug } from '@/lib/theme/validate'
import { pickerQuestions, resolvePicker, PICKER_FEELS } from '@/lib/spaces/space-picker'
import { isMegaNicheId, type MegaNicheId, type MegaThemeId } from '@/lib/theme/mega-theme'
import type { SpaceVisibility } from '@/components/spaces/create-flow/name-step'
import type { PickerDone } from './space-picker'

export const SETUP_SCOPE = 'spaces-new.setup-v1'
export interface SpaceSetup {
  step: string
  choiceId: string
  choiceTouched: boolean
  decideLater: boolean
  intents: string[]
  plan: WizardPlan
  name: string
  slug: string
  slugTouched: boolean
  visibility: SpaceVisibility
  heardAbout: string
  picking: boolean
  pickerIndex: number
  picked: PickerDone
  theme: MegaThemeId | null
  arrivedTheme: MegaThemeId | null
  arrivedNiche: MegaNicheId | null
}

// Every answer comes back through the same catalogs that serve a new visit. A removed
// setup or newly exclusive look must never silently turn into a different purchase.
export function readSetup(raw: string | undefined, options: {
  steps: string[]
  choices: { id: string }[]
  heardAboutOptions?: readonly string[]
  claimedThemes?: readonly string[]
  pickerEnabled?: boolean
}): SpaceSetup | null {
  if (!raw) return null
  try {
    const d = JSON.parse(raw)
    if (!d || typeof d !== 'object' || !options.steps.includes(d.step) ||
        !options.choices.some(c => c.id === d.choiceId) || !Array.isArray(d.intents) ||
        typeof d.name !== 'string' || typeof d.slug !== 'string' ||
        !['network', 'private'].includes(d.visibility) || !d.picked) return null
    const arrivedNiche = isMegaNicheId(d.arrivedNiche) ? d.arrivedNiche : null
    const lookup = (id: unknown) => WIZARD_THEMES.find(t => t.id === id && !options.claimedThemes?.includes(t.id))?.id ?? null
    const theme = lookup(d.theme)
    const picked = resolvePicker(d.picked, arrivedNiche)
    const picking = d.picking === true && !!options.pickerEnabled
    let step = d.step
    if (options.steps.indexOf(step) > options.steps.indexOf('identity') && (!d.name.trim() || !isSafeSlug(d.slug))) step = 'identity'
    else if (step === 'start' && d.theme && !theme) step = 'look'
    return {
      step, choiceId: d.choiceId, choiceTouched: d.choiceTouched === true, decideLater: d.decideLater === true,
      intents: parseIntents(d.intents), plan: parsePlanHint(d.plan), name: d.name.slice(0, 200), slug: d.slug.slice(0, 40),
      slugTouched: d.slugTouched === true, visibility: d.visibility,
      heardAbout: options.heardAboutOptions?.includes(d.heardAbout) ? d.heardAbout : '',
      picking, pickerIndex: Number.isInteger(d.pickerIndex) && d.pickerIndex >= 0 && d.pickerIndex < pickerQuestions(arrivedNiche).length ? d.pickerIndex : 0,
      picked: { niche: picking && d.picked.niche === 'other' ? 'other' : picked.niche, action: picked.action,
        feel: PICKER_FEELS.find(f => f.theme === picked.theme && f.live && !options.claimedThemes?.includes(f.theme))?.id ?? null,
        site: picking && typeof d.picked.site === 'string' ? d.picked.site.slice(0, 300) : picked.sourceUrl },
      theme, arrivedTheme: lookup(d.arrivedTheme), arrivedNiche,
    }
  } catch {
    return null
  }
}
