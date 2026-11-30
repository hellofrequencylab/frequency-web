import { NEW_WORLD_KIT_LAYOUTS, NewWorldKitSpotlightLayout } from './new-world-kit-layouts'
import { newWorldKitSpotlightContent, newWorldNoLinksContent } from '@/lib/spotlight/new-world-kit-content'

// THE SPOTLIGHT LAYOUTS ACCEPTANCE FRAMES (BLD-214C; the handoff's "Spotlight Layouts" screen). The six New World link-page
// layouts side by side, each the REAL layout (new-world-kit-layouts.tsx) inside a phone frame, so a layout can be matched
// against the design. Two states: with a main button (the kit's sample page) and with no links yet (the layout's empty
// state). Server Component, no hooks. The frame is Frequency chrome; the theme reaches only the screen inside it, where
// the layout carries its own tokens. The frame is the Spotlight editor's device (spotlight-preview-frame.tsx): 390 by 844.

export type NewWorldLayoutsState = 'button' | 'empty'

const DEVICE_W = 390
const DEVICE_H = 844
/** The kit the frames draw: Your place, the one kit that offers all six layouts with nothing niche in it. */
const KIT = 'general'

export function NewWorldLayoutFrames({ register, state, fontClass = '' }: { register: 'night' | 'day'; state: NewWorldLayoutsState; fontClass?: string }) {
  const content = state === 'empty' ? newWorldNoLinksContent(KIT) : newWorldKitSpotlightContent(KIT)
  return (
    <div className="flex flex-wrap gap-x-8 gap-y-14" data-layouts-state={state} data-layouts-register={register}>
      {NEW_WORLD_KIT_LAYOUTS.map((l) => (
        <figure key={l.id} className="m-0 flex flex-col gap-3" data-layout-frame={l.id}>
          <figcaption>
            <span className="block text-body font-semibold text-text">{l.label}</span>
            <span className="block text-body-sm text-muted">{l.blurb}</span>
          </figcaption>
          <div className="rounded-[2.75rem] border border-border-strong bg-surface-elevated p-2.5 lift-2" style={{ width: DEVICE_W + 22 }}>
            {/* The screen scrolls; the page inside it is a picture to match, so its links and form are inert. */}
            <div
              className="overflow-y-auto overflow-x-hidden rounded-[2.25rem] bg-canvas"
              style={{ width: DEVICE_W, height: DEVICE_H }}
              tabIndex={0}
              role="group"
              aria-label={`${l.label} layout, ${register === 'day' ? 'Day' : 'Night'}, ${state === 'empty' ? 'no links yet' : 'with a main button'}`}
            >
              <div className={`flex flex-col ${fontClass}`} style={{ minHeight: '100%' }} inert>
                <NewWorldKitSpotlightLayout layout={l.id} content={content} register={register} className="flex-1" />
              </div>
            </div>
          </div>
        </figure>
      ))}
    </div>
  )
}
