'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog } from '@/components/ui/dialog'
import { isError } from '@/lib/action-result'
import { deleteSpaceContact } from '@/lib/crm/delete-contact-actions'

// Delete a contact, with a confirm step that says what stays and what goes (LIVE-4684, owner ruling
// 2026-12-22). The action checks the caller again.

export function DeleteContactButton({ spaceId, slug, contactId, name, backHref }: {
  spaceId: string
  slug: string
  contactId: string
  name: string
  /** Where to go once the contact is gone. */
  backHref: string
}) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [pending, start] = useTransition()

  function remove() {
    setError(null)
    start(async () => {
      const r = await deleteSpaceContact(spaceId, slug, contactId).catch(() => ({
        error: 'We could not tell if that worked. Refresh the page to check.',
      }))
      if (isError(r)) {
        setError(r.error)
        return
      }
      router.push(backHref)
      router.refresh()
    })
  }

  return (
    <>
      <Button variant="dangerOutline" size="sm" onClick={() => { setError(null); setOpen(true) }}>
        <Trash2 className="h-4 w-4" aria-hidden /> Delete contact
      </Button>
      <Dialog open={open} onClose={() => { if (!pending) setOpen(false) }} ariaLabelledBy="delete-contact-title" className="max-w-md" align="center">
        <div className="max-h-[85vh] w-full space-y-3 overflow-y-auto rounded-card border border-border bg-surface p-6 lift-3">
          <h3 id="delete-contact-title" className="break-words text-body font-semibold text-text">Delete {name}?</h3>
          <p className="text-body-sm text-muted">
            Messages they sent you are kept in Relay, without their name or email. The sender shows as
            &ldquo;Deleted contact&rdquo; and you can no longer reply on those threads.
          </p>
          <p className="text-body-sm text-muted">
            Your notes, tasks and history for this person are deleted. Deals, bookings and orders stay as they
            are. A nickname or other detail typed inside a message, or a file they sent, may still identify them.
          </p>
          <p className="text-body-sm text-muted">
            If they asked not to be emailed, that still holds. If they write again, they start as a new contact.
            This cannot be undone.
          </p>
          {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
          <div className="flex flex-wrap justify-end gap-2 pt-1">
            <Button variant="secondary" size="sm" disabled={pending} onClick={() => setOpen(false)}>Keep contact</Button>
            <Button variant="danger" size="sm" disabled={pending} onClick={remove}>
              {pending ? 'Deleting' : 'Delete contact'}
            </Button>
          </div>
        </div>
      </Dialog>
    </>
  )
}
