'use client'

import { useState, useTransition } from 'react'
import { myLayoutPreference, type LayoutChoice } from '@/app/(main)/settings/notifications/layout-memory'
import { AUTHOR_LAYOUTS } from '@/lib/sites/editor/vera-authoring'
import { isError } from '@/lib/action-result'

export type LayoutMemoryProps = { choice: LayoutChoice['layout']; buttonClass: string }

export function LayoutMemoryControls({ choice, buttonClass, styles }: LayoutMemoryProps & {
  styles?: Readonly<Record<string, string>>
}) {
  const [saved, setSaved] = useState<LayoutChoice>()
  const [message, setMessage] = useState('')
  const [busy, start] = useTransition()
  function check(change?: LayoutChoice) {
    setMessage('')
    start(async () => {
      try {
        const result = await myLayoutPreference(change)
        if (isError(result)) {
          setSaved(undefined)
          setMessage(result.error)
          return
        }
        setSaved(result.data)
        const preset = result.data.layout
        setMessage(preset ? 'Saved layout: ' + AUTHOR_LAYOUTS[preset] + '. Choose it above to preview.'
          : change ? 'Layout forgotten.' : 'No saved layout. Preview one above to save it.')
      } catch {
        setSaved(undefined)
        setMessage('Could not verify your preference. Check your saved layout again.')
      }
    })
  }
  return (
    <div className="grid gap-2 py-2">
      <p className={styles?.status ?? 'text-meta text-muted'}>Save just the layout name in your personal Vera memory. You can check it in the website and Space editors. Vera can also use it in chat. Your words stay here.</p>
      <div className={styles?.actions ?? 'flex flex-wrap gap-2'}>
        <button type="button" className={buttonClass} disabled={busy} onClick={() => check()}>Check saved layout</button>
        {saved && choice && saved.layout !== choice && (
          <button type="button" className={buttonClass} disabled={busy}
            onClick={() => check({ token: saved.token, layout: choice })}>Remember {AUTHOR_LAYOUTS[choice]}</button>
        )}
        {saved?.layout && <button type="button" className={buttonClass} disabled={busy}
          onClick={() => check({ token: saved.token, layout: null })}>Forget layout</button>}
      </div>
      <p role="status" className={styles?.status ?? 'text-meta text-muted'}>{busy ? 'Checking…' : message}</p>
    </div>
  )
}
