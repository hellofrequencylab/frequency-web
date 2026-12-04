'use client'

// ARCHIVE A CONVERSATION (owner 2026-12-03: "Make it possible to archive messages like ..."). Archive is the
// closed status: the thread leaves Waiting on you and All conversations and waits under Archived, and a new
// message from the person reopens it by itself (reopenConversationIfClosed on the inbound path). Restore sets
// it back to open. It calls the same staff-gated triage action as the status picker.

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Archive, ArchiveRestore, Loader2 } from 'lucide-react'
import { isError, type ActionResult } from '@/lib/action-result'
import { setConversationTriage } from '@/app/(main)/admin/crm/conversations/actions'
import { Button } from '@/components/ui/button'

export function ArchiveButton({
  conversationId,
  archived,
  afterHref,
  triageAction = setConversationTriage,
}: {
  conversationId: string
  archived: boolean
  /** Where to land once the thread leaves the current list. */
  afterHref: string
  triageAction?: (input: { conversationId: string; status?: string }) => Promise<ActionResult>
}) {
  const router = useRouter()
  const [pending, start] = useTransition()

  function toggle() {
    start(async () => {
      const res = await triageAction({ conversationId, status: archived ? 'open' : 'closed' })
      if (!isError(res)) {
        router.push(afterHref)
        router.refresh()
      }
    })
  }

  return (
    <Button
      type="button"
      onClick={toggle}
      disabled={pending}
      variant="secondary"
      size="xs"
      title={archived ? 'Move this conversation back to your inbox' : 'Hide this conversation. It comes back if they write again.'}
    >
      {pending ? <Loader2 className="size-3.5 animate-spin" /> : archived ? <ArchiveRestore className="size-3.5" /> : <Archive className="size-3.5" />}
      {archived ? 'Restore' : 'Archive'}
    </Button>
  )
}
