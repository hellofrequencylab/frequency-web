'use client'

import { RecordingPickerControl } from '@/components/airwaves/recording-picker-control'
import { useSpaceEditorSlug } from './space-editor-context'

// The Recording role block's PICKER (LIVE-4933): a Puck custom field over the one Airwaves picker
// (components/airwaves/recording-picker-control.tsx), which lists the Space's own Recordings from the gated list route.
// The Space comes from the SpaceEditor context both editor surfaces provide (the website editor's path is not always
// /spaces/<slug>/...), and the picker falls back to the path when there is none. The slug is UNTRUSTED UX plumbing:
// the list route re-gates it. It mirrors the Loom image field pattern, so it renders in BOTH the desktop <Puck> panel
// and the mobile FieldForm. Semantic tokens only; voice canon (no em dashes).

type CustomFieldRenderArgs = { value?: unknown; onChange: (value: string) => void }

function RecordingPickerField({ value, onChange }: CustomFieldRenderArgs) {
  const slug = useSpaceEditorSlug()
  return (
    <RecordingPickerControl
      label="Recording"
      value={typeof value === 'string' ? value : ''}
      onChange={(id) => onChange(id ?? '')}
      spaceSlug={slug ?? undefined}
    />
  )
}

/** The pick-a-recording field: stores the Recording id as a string. */
export const recordingPickerField = {
  type: 'custom' as const,
  label: 'Recording',
  render: ({ value, onChange }: CustomFieldRenderArgs) => <RecordingPickerField value={value} onChange={onChange} />,
}
