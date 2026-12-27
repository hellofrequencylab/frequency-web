// ONE-TAP ANSWERS FROM THE LOCK SCREEN (EMAIL-142, design screen S4).
//
//   POST /api/spaces/approval   { spaceId, enrollmentId, answer: 'send' | 'skip' | 'undo' }
//
// The service worker (public/sw.js) posts here when the owner taps Send, or Undo, on a "waiting for your OK"
// notification. It runs with the owner's own session cookie: the caller is established first, and the answer
// itself goes through the same actions the Automation page uses, which check that this person may edit this
// Space's automations (requireAutomationEditor). A signed-out tap gets 401 and the worker opens the page instead.

import { getCallerProfile } from '@/lib/auth'
import { answerDripApprovalAction, undoDripApprovalAction } from '@/lib/spaces/automation'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f-]{36}$/i
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

export async function POST(req: Request) {
  const caller = await getCallerProfile()
  if (!caller) return json({ error: 'Sign in to answer.' }, 401)
  let input: Record<string, unknown> = {}
  try {
    input = (await req.json()) as Record<string, unknown>
  } catch {
    return json({ error: 'Bad request.' }, 400)
  }
  const spaceId = typeof input.spaceId === 'string' && UUID.test(input.spaceId) ? input.spaceId : null
  const enrollmentId = typeof input.enrollmentId === 'string' && UUID.test(input.enrollmentId) ? input.enrollmentId : null
  const answer = input.answer === 'send' || input.answer === 'skip' || input.answer === 'undo' ? input.answer : null
  if (!spaceId || !enrollmentId || !answer) return json({ error: 'Bad request.' }, 400)
  const res =
    answer === 'undo' ? await undoDripApprovalAction(spaceId, enrollmentId) : await answerDripApprovalAction(spaceId, enrollmentId, answer)
  return 'error' in res ? json({ error: res.error }, 409) : json({ ok: true })
}
