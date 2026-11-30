// THE NEW WORLD TRY-ON DATA (BLD-214B; the handoff's Theme Feature Page). What the kit picker, the function chips, the four
// live-drawn surface previews and the Looks row on /themes/new-world read. Nothing here is written by hand: the kits and their
// lines come from the kit index, each kit's functions from the live kit (lib/sites/kits/new-world-variants.ts) through the one
// function list (lib/sites/new-world-functions.ts), the sample words from the kit's own Spotlight content, and the Looks and
// the starting register from the theme manifest. PURE, and read on the server only: the page hands the result to the client
// island as props, so the kits' copy and the manifest stay out of the browser bundle.
import manifest from '@/lib/themes/manifests/new-world.manifest.json'
import { NEW_WORLD_KIT_INDEX } from '@/lib/sites/kits/new-world-profile-index'
import { newWorldKitFunctions } from '@/lib/sites/kits/new-world-variants'
import { NEW_WORLD_FUNCTIONS } from '@/lib/sites/new-world-functions'
import { newWorldKitSpotlightContent } from '@/lib/spotlight/new-world-kit-content'

export type NewWorldRegister = 'night' | 'day'

export interface NewWorldTryKit {
  id: string
  /** The kit's name and its one line, as the kit library shows them. */
  name: string
  who: string
  /** The functions the live kit turns on, in the one list's order. */
  functions: { id: string; label: string }[]
  /** The kit's own sample words, for the four previews. */
  sample: { name: string; line: string; title: string; em: string; cta: string; doors: string[]; tabs: string[] }
}

export interface NewWorldTryLook {
  id: string
  label: string
  register: NewWorldRegister
  corners: string
  type: string
  image: string
}

const FN = new Map(NEW_WORLD_FUNCTIONS.map((f) => [f.id, f]))

export const NEW_WORLD_TRY_KITS: NewWorldTryKit[] = NEW_WORLD_KIT_INDEX.map((k) => {
  const fns = newWorldKitFunctions(k.niche).map((id) => FN.get(id)!)
  const c = newWorldKitSpotlightContent(k.niche, { sample: false })
  // The previews show the first three ways in. The events door reads the function's own name, "What's Happening".
  const first = fns.slice(0, 3)
  return {
    id: k.niche,
    name: k.label,
    who: k.description,
    functions: fns.map((f) => ({ id: f.id, label: f.label })),
    sample: { name: c.name, line: c.descriptor, title: c.hero.title, em: c.hero.em, cta: c.cta.label, doors: first.map((f) => (f.id === 'events' ? f.label : f.door)), tabs: first.map((f) => f.space) },
  }
})

/** The theme's own dials: what a preview wears when no Look is chosen. */
export const NEW_WORLD_OWN_LOOK = {
  register: manifest.editor.dials.register.default as NewWorldRegister,
  corners: 'soft',
  type: manifest.editor.dials.type.default,
  image: manifest.editor.dials.image.default,
}

/** The Looks, straight from the manifest: each one's register, corners, type voice and image treatment. */
export const NEW_WORLD_TRY_LOOKS: NewWorldTryLook[] = manifest.editor.looks.map((l) => ({
  id: l.id,
  label: l.label,
  register: l.dials.register as NewWorldRegister,
  corners: l.dials.corners,
  type: l.dials.type,
  image: l.dials.image,
}))
