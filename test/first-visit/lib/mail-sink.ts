// A local mail sink. It keeps synthetic messages in memory. It has no provider, no key and no
// network call, so it cannot send. An address outside the reserved test domains is refused: a real
// address in a fixture is a mistake to stop, not a message to keep.

interface SinkMessage {
  to: string
  subject: string
  html?: string
  text?: string
}

const RESERVED = /@(?:[a-z0-9-]+\.)*(?:example|test|invalid|example\.(?:com|net|org))$/i

export function isSyntheticAddress(address: string): boolean {
  return /^[^@\s,<>]+@[^@\s,<>]+$/.test(address) && RESERVED.test(address)
}

export function createMailSink() {
  const messages: SinkMessage[] = []
  return {
    messages: messages as readonly SinkMessage[],
    /** Record a message. Accepts an unknown payload, so a queue row can be handed straight in. */
    record(payload: unknown): SinkMessage {
      const p = (payload ?? {}) as Record<string, unknown>
      const to = Array.isArray(p.to) ? p.to : [p.to]
      if (to.length !== 1 || typeof to[0] !== 'string') throw new Error('mail sink: one recipient per message')
      if (!isSyntheticAddress(to[0])) throw new Error('mail sink: refused an address outside the reserved test domains')
      if (typeof p.subject !== 'string' || !p.subject.trim()) throw new Error('mail sink: a message needs a subject')
      const message: SinkMessage = {
        to: to[0].toLowerCase(),
        subject: p.subject,
        ...(typeof p.html === 'string' ? { html: p.html } : {}),
        ...(typeof p.text === 'string' ? { text: p.text } : {}),
      }
      messages.push(message)
      return message
    },
    to: (address: string) => messages.filter((m) => m.to === address.toLowerCase()),
    clear: () => { messages.length = 0 },
  }
}
