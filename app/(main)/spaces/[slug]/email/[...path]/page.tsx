import { Suspense } from 'react'
import { notFound } from 'next/navigation'
import { EmailEditorLoading } from '@/components/frequency/email/editor-states'
import { EmailStepWrite, EmailWriteNew, EmailWriteOne } from '../_routes/write'
import { EmailSequenceNew, EmailSequenceOne, EmailSequencesList } from '../_routes/sequences'
import { EmailsLoading } from '@/components/frequency/email/emails'
import { EmailAudiences, EmailAudiencesLoading } from '../_routes/audiences'
import { EmailResultOne, EmailResultsList, EmailResultsLoading } from '../_routes/results'
import { EmailSettings } from '../_routes/settings'
import { EmailAutopilot, EmailAutopilotOne } from '../_routes/autopilot'
import { EmailMessages, EmailMessageOne } from '../_routes/messages'
import { EmailAutopilot, EmailAutopilotOne } from '../_routes/autopilot'

// THE EMAIL APP'S PATH ROUTE. Home (/email) and Emails (/email/emails) keep their own pages; every other screen
// of the app is drawn here, one case per address, so the whole app costs the deploy three functions instead of
// one per screen. The 2026-12-28 stack crossed the 8 GB check:build-budget with a page per screen (each route is
// its own function, ADR-1002): fix the fan-out, never raise the budget. Each case keeps its own loading look.

type Params = { slug: string; path: string[] }
type Search = Record<string, string | string[] | undefined>

const TITLES: Record<string, string> = { write: 'Write an email', sequences: 'Sequences', audiences: 'Audiences', results: 'Results', settings: 'Email settings', autopilot: 'Autopilot', messages: 'Messages', autopilot: 'Autopilot' }

export async function generateMetadata({ params }: { params: Promise<Params> }) {
  const { path } = await params
  const head = path[0] ?? ''
  if (head === 'write' && path.length === 1) return { title: 'New email' }
  if (head === 'sequences' && path.length === 4) return { title: 'Sequence email' }
  if (head === 'sequences' && path.length === 2) return { title: path[1] === 'new' ? 'New sequence' : 'Sequence' }
  return { title: TITLES[head] ?? 'Email' }
}

export default async function EmailAppPath({ params, searchParams }: { params: Promise<Params>; searchParams?: Promise<Search> }) {
  const { slug, path } = await params
  const [head, id, ...rest] = path
  // EMAIL-202: /email/sequences/<sequence>/step/<step> opens the writer on one sequence step.
  const stepId = head === 'sequences' && id && rest.length === 2 && rest[0] === 'step' ? rest[1] : null
  if (rest.length && !stepId) notFound()
  const sp = (await searchParams) ?? {}

  if (stepId && id) {
    return (
      <Suspense fallback={<EmailEditorLoading />}>
        <EmailStepWrite slug={slug} sequenceId={id} stepId={stepId} />
      </Suspense>
    )
  }

  if (head === 'write') {
    return (
      <Suspense fallback={<EmailEditorLoading />}>
        {id ? <EmailWriteOne slug={slug} id={id} /> : <EmailWriteNew slug={slug} start={sp.start} to={sp.to} />}
      </Suspense>
    )
  }
  if (head === 'sequences') {
    const screen = !id ? <EmailSequencesList slug={slug} /> : id === 'new' ? <EmailSequenceNew slug={slug} /> : <EmailSequenceOne slug={slug} id={id} />
    return <Suspense fallback={<EmailsLoading />}>{screen}</Suspense>
  }
  if (head === 'audiences' && !id) {
    return <Suspense fallback={<EmailAudiencesLoading />}><EmailAudiences slug={slug} sp={sp} /></Suspense>
  }
  if (head === 'results') {
    return <Suspense fallback={<EmailResultsLoading />}>{id ? <EmailResultOne slug={slug} id={id} /> : <EmailResultsList slug={slug} />}</Suspense>
  }
  if (head === 'autopilot') {
    return <Suspense fallback={<EmailsLoading />}>{id ? <EmailAutopilotOne slug={slug} id={id} /> : <EmailAutopilot slug={slug} />}</Suspense>
  }
  if (head === 'messages') {
    return <Suspense fallback={<EmailsLoading />}>{id ? <EmailMessageOne slug={slug} id={id} /> : <EmailMessages slug={slug} />}</Suspense>
  }
  if (head === 'autopilot') {
    return <Suspense fallback={<EmailsLoading />}>{id ? <EmailAutopilotOne slug={slug} id={id} /> : <EmailAutopilot slug={slug} />}</Suspense>
  }
  if (head === 'settings' && !id) {
    return <Suspense fallback={<EmailsLoading />}><EmailSettings slug={slug} /></Suspense>
  }
  notFound()
}
