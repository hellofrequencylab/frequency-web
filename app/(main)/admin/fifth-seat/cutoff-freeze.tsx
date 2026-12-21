'use client'

// The one button of the read at a cut-off (LIVE-4606), and what the server said back. The form sends the
// cut-off day and nothing else: the server computes every number itself (./cutoff-actions.ts).
//
// The block renders this for every chosen day, with or without the button, so it keeps its place when the
// page comes back frozen and can still say what happened.
import { useActionState } from 'react'
import { Button } from '@/components/ui/button'
import { freezeCutoffRead, type FreezeResult } from './cutoff-actions'

/** What to say after a press. A page nobody has pressed anything on says nothing. */
function answer(result: FreezeResult | null): string {
  if (!result) return ''
  if (!result.ok) return result.error
  return result.already ? 'A read was already frozen for this day. Nothing was changed.' : 'Frozen. These numbers are now the answer for this day.'
}

export function FreezeReadForm({ day, offer }: { day: string; offer: boolean }) {
  const [result, action, pending] = useActionState<FreezeResult | null, FormData>(freezeCutoffRead, null)
  const said = answer(result)
  return (
    <div>
      {offer && (
        <form action={action}>
          <input type="hidden" name="cutoff" value={day} />
          <Button type="submit" size="sm" loading={pending}>
            Freeze this read
          </Button>
        </form>
      )}
      {/* Always here, so the answer is announced when it arrives. Empty, it takes no room. */}
      <p role="status">
        {said && <span className={`block text-body-sm ${offer ? 'mt-2 ' : ''}${result?.ok ? 'text-text' : 'text-danger'}`}>{said}</span>}
      </p>
    </div>
  )
}
