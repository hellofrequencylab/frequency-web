import { checkDeviceReply, prepareDevicePrompt, type ConnectionSource } from './connections'

// Only the browser's built-in Prompt API. No third-party installers, local daemon
// credentials, server provider or account fallback. Each click gets one session.
interface DeviceSession {
  prompt(input: string, options: { signal: AbortSignal }): Promise<string>
  destroy(): void
}

const language = {
  expectedInputs: [{ type: 'text', languages: ['en'] }],
  expectedOutputs: [{ type: 'text', languages: ['en'] }],
}
type DeviceModel = {
  availability(options: typeof language): Promise<string>
  create(options: typeof language & {
    signal: AbortSignal
    monitor?: (events: { addEventListener(type: 'downloadprogress', cb: (event: { loaded: number }) => void): void }) => void
  }): Promise<DeviceSession>
}
const unavailable = { ok: false, error: 'This browser needs a ready on-device model. Nothing was sent.' } as const
const stopped = { ok: false, error: 'On-device drafting stopped. Nothing was sent.' } as const

export async function runDeviceDraft(source: ConnectionSource, reviewed: string, signal: AbortSignal) {
  const prompt = prepareDevicePrompt(source)
  if (signal.aborted || !prompt || prompt !== reviewed) return stopped
  let session: DeviceSession | undefined
  function release() {
    const current = session
    session = undefined
    // A browser can close the session itself when the signal aborts.
    try { current?.destroy() } catch { /* no session to reuse */ }
  }
  try {
    const model = (globalThis as typeof globalThis & { LanguageModel?: DeviceModel }).LanguageModel
    if (!globalThis.isSecureContext || !model) return unavailable
    const state = await model.availability(language)
    if (state === 'downloadable' || state === 'downloading') return { ...unavailable, setup: true } as const
    if (state !== 'available') return unavailable
    if (signal.aborted) return stopped
    session = await model.create({ ...language, signal })
    if (signal.aborted) return stopped
    signal.addEventListener('abort', release, { once: true })
    const result = await session.prompt(prompt, { signal })
    if (signal.aborted || prepareDevicePrompt(source) !== reviewed) return stopped
    const checked = checkDeviceReply(source, result)
    if (checked.ok) return checked
    return { ok: false, error: 'The draft did not pass the calendar text check. Try again or discard it.' } as const
  } catch {
    return stopped
  } finally {
    signal.removeEventListener('abort', release)
    release()
  }
}

// A first visit can require a browser-managed model download. This is a
// distinct user gesture. The setup session receives no request or Space data.
export async function prepareBrowserModel(signal: AbortSignal, onProgress: (percent: number) => void): Promise<boolean> {
  try {
    const model = (globalThis as typeof globalThis & { LanguageModel?: DeviceModel }).LanguageModel
    if (signal.aborted || !globalThis.isSecureContext || !model) return false
    const session = await model.create({
      ...language,
      signal,
      monitor(events) {
        events.addEventListener('downloadprogress', ({ loaded }) => {
          if (!signal.aborted && loaded >= 0 && loaded <= 1) onProgress(Math.round(loaded * 100))
        })
      },
    })
    session.destroy()
    return !signal.aborted
  } catch {
    return false
  }
}
