// VERA'S BLOCK COACH ON THE WEBSITE BUILDER (LIVE-4636, PROG-E8; dark behind EDITOR_CANVAS). The rule for coaching a
// website section. Website sections are the Puck config blocks (lib/page-editor/config.tsx), which carry no E1 block
// contract, so the coach's fields come from the block's own Puck field list instead: its top-level `text` and
// `textarea` fields, labelled as the inspector labels them. Lists, links, pictures, toggles and choices are not asked
// about, the same cut lib/builder/vera-coach.ts coachableFields makes on a contract. The fields are always read on the
// server from the block type, so the browser can name a block but never invent a field.
//
// A WEBSITE SECTION ARRIVES WITH SAMPLE WORDS. addBlock fills a new section from its defaultProps, so the words a
// section was born with are the block's, not the owner's. A value still equal to its default counts as empty, which
// lets the creation-time rule (veraMayCoachBlock: she speaks first only while the word fields are empty) hold on a
// just-added section, and keeps sample copy out of the model's context.
//
// PURE: no IO, no React. lib/sites/editor/actions.ts askVeraAboutWebsiteBlock makes the call.

import type { Config } from '@/lib/page-editor/types'
import type { CoachField } from '@/lib/builder/vera-coach'

/** The word fields Vera may ask about on one website block type. Empty for an unknown type. */
export function websiteCoachFields(config: Pick<Config, 'components'>, blockType: string): CoachField[] {
  if (!Object.hasOwn(config.components, blockType)) return []
  const fields = config.components[blockType]?.fields ?? {}
  return Object.entries(fields).flatMap(([key, field]) =>
    field && (field.type === 'text' || field.type === 'textarea')
      ? [{ key, label: typeof field.label === 'string' && field.label.trim() ? field.label.trim() : key, type: field.type }]
      : [],
  )
}

/** The block's values as the coach may read them: short strings only, the coach's own fields only, and a value still
 *  equal to the block's sample default read as empty. Anything else the browser sent is dropped. */
export function websiteCoachValues(raw: unknown, fields: readonly CoachField[], defaults?: Readonly<Record<string, unknown>>): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, string> = {}
  for (const field of fields) {
    const value = (raw as Record<string, unknown>)[field.key]
    if (typeof value !== 'string') continue
    const sample = defaults?.[field.key]
    out[field.key] = typeof sample === 'string' && sample.trim() === value.trim() ? '' : value.slice(0, 400)
  }
  return out
}
