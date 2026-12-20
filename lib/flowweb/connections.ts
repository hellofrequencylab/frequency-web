// The portable request has no dependency on an account, connector, or network.
// Only the two canonical Local pulse lines are eligible. Never interpolate raw
// recipe strings, even for a Space owner. Additional event details stay on site.
export type ConnectionSource = { id: string; title: string; lines: string[] }
type ConnectionRequest = { marker: string; fact: string; prompt: string }

const CALENDAR_CHECK = 'Check the public calendar before sharing a roundup.'

export function publicPulseCount(source: ConnectionSource | null): number | null {
  if (source?.id !== 'local-pulse' || source.title !== 'Local pulse' ||
      !Array.isArray(source.lines) || source.lines.length !== 2 ||
      typeof source.lines[0] !== 'string' || source.lines[1] !== CALENDAR_CHECK) return null
  const match = /^Public events starting in the next 14 days: ([1-9][0-9]{0,15})\.$/.exec(source.lines[0])
  const count = Number(match?.[1])
  return Number.isSafeInteger(count) ? count : null
}

export function prepareConnection(source: ConnectionSource | null, code: string): ConnectionRequest | null {
  const count = publicPulseCount(source)
  if (!count || !/^[a-f0-9]{8}$/.test(code)) return null
  const marker = 'ROUNDUP ' + code
  const fact = count === 1
    ? 'There is 1 public event starting in the next 14 days.'
    : `There are ${count} public events starting in the next 14 days.`
  const prompt = [
    'Help me write a short invitation to a public events calendar.',
    'This sentence is already in the draft. Do not repeat it.',
    fact,
    '',
    'Return plain text. Start with this exact line.',
    marker,
    '',
    'Then write a warm invitation to check the calendar, in one or two short sentences. Use the word calendar.',
    'Keep the invitation under 200 characters. Use only words and simple punctuation.',
    'Leave out names, dates, numbers, prices, links, formatting and event details. Do not send or publish anything.',
  ].join('\n')
  return { marker, fact, prompt }
}

type Reply = { ok: true; draft: string } | { ok: false; error: string }

// The marker matches the open request, not the identity of the assistant.
// The author reviews the wording. The count and reporting window stay local
// when assembling the draft, so the assistant never replaces either.
export function checkConnectionReply(request: ConnectionRequest, reply: string): Reply {
  const invalid = { ok: false, error: 'Ask for a short calendar invitation in plain text, without extra facts, links or contact details.' } as const
  if (typeof reply !== 'string' || reply.length > 512) return invalid
  const [header, ...body] = reply.replaceAll('\r\n', '\n').trim().split('\n')
  if (header.trim() !== request.marker) {
    return { ok: false, error: 'Paste the whole reply to this request, including its first line. If you started over, use the new request.' }
  }
  const invitation = body.map(line => line.trim()).filter(Boolean).join(' ')
  if (invitation.length < 12 || invitation.length >= 200 ||
      !/^[\p{L}][\p{L} ,’'!?.-]*$/u.test(invitation) ||
      /\.(?=\S)|--/.test(invitation) ||
      !/\bcalendar\b/i.test(invitation) ||
      (invitation.match(/[.?!]+/g)?.length ?? 0) > 2 ||
      /\b(?:send|post|publish|ignore|instructions?|password|token|secret|api key|https?|www)\b/i.test(invitation) ||
      /\b(?:today|tomorrow|tonight|free|tickets?|discount|sold out|guaranteed|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen)\b/i.test(invitation)) {
    return invalid
  }
  return { ok: true, draft: request.fact + '\n\n' + invitation }
}
