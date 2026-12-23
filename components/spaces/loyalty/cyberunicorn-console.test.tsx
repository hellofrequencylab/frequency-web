// @vitest-environment jsdom
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Device Studio: the staff console's write flow, driven through the real component, the real protocol
// client (lib/device/client.ts) and the real Web Serial transport (lib/device/web-serial.ts).
//
// SIMULATION, not a physical check. The CyberUnicorn is a SIMULATED USB serial port below: it answers the
// protocol lines the page sends with invented replies, and "unplugging" it closes the fake port. No
// board, reader, cable or tag is involved, so nothing here shows that real hardware writes or reads back
// correctly. MOCKED: every server action (the staff gate and the database are proven in
// lib/devices/console-gate.test.ts and test/local-db/device_card_cap.py).

const CARD_URL = 'https://frequencylocal.com/c/abcdefghijklmnopqrstuv'
/** The link an unfinished card gets when it is picked up again. Invented, like every link here. */
const NEW_URL = 'https://frequencylocal.com/c/zyxwvutsrqponmlkjihgfe'
const DOOR_URL = 'https://frequencylocal.com/n/4b3f1c2e-8d7a-4c1b-9e2f-1a2b3c4d5e6f?s=v1.sig&m=nfc'
const SPACE = { spaceId: 'space-1', spaceName: 'Sample Studio' }

const startConsoleCard = vi.fn()
const finishConsoleCard = vi.fn(async (..._a: unknown[]) => ({ data: undefined }))
const cancelConsoleCard = vi.fn(async (..._a: unknown[]) => ({ data: undefined }))
type Leftover = { cardId: string; spaceId: string | null; spaceName: string | null; memberName: string; memberHandle: string | null; printed: string; startedAt: string }
const unfinishedConsoleCards = vi.fn(async (..._a: unknown[]): Promise<{ data: { cards: Leftover[] } }> => ({ data: { cards: [] } }))
const resumeUnfinishedCard = vi.fn()
const abandonUnfinishedCard = vi.fn(async (..._a: unknown[]): Promise<{ data: undefined } | { error: string }> => ({ data: undefined }))
const startSpaceTag = vi.fn(async (..._a: unknown[]) => ({ data: { nodeId: 'node-1', url: DOOR_URL } }))
const finishSpaceTag = vi.fn(async (..._a: unknown[]) => ({ data: undefined }))
type TapAnswer = { data: { name: string; at: string } | null } | { error: string }
const checkPlacardTap = vi.fn(async (..._a: unknown[]): Promise<TapAnswer> => ({ data: null }))

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('next/font/local', () => ({ default: () => ({ variable: 'font', className: 'font', style: { fontFamily: 'monospace' } }) }))
vi.mock('@/lib/devices/actions', () => ({
  startConsoleCard: (...a: unknown[]) => startConsoleCard(...a),
  finishConsoleCard: (...a: unknown[]) => finishConsoleCard(...a),
  cancelConsoleCard: (...a: unknown[]) => cancelConsoleCard(...a),
  unfinishedConsoleCards: (...a: unknown[]) => unfinishedConsoleCards(...a),
  resumeUnfinishedCard: (...a: unknown[]) => resumeUnfinishedCard(...a),
  abandonUnfinishedCard: (...a: unknown[]) => abandonUnfinishedCard(...a),
  provisionConsoleScanner: vi.fn(),
  readConsoleScanner: vi.fn(async () => ({ data: null })),
  retireConsoleScanner: vi.fn(),
}))
vi.mock('@/lib/devices/tag-actions', () => ({
  startSpaceTag: (...a: unknown[]) => startSpaceTag(...a),
  finishSpaceTag: (...a: unknown[]) => finishSpaceTag(...a),
  readSpaceTags: vi.fn(async () => ({ data: [] })),
  dropSpaceTag: vi.fn(),
  checkPlacardTap: (...a: unknown[]) => checkPlacardTap(...a),
  checkTagScan: vi.fn(async () => ({ data: null })),
  findConsoleMembers: vi.fn(async () => ({ data: [] })),
  findTagTargets: vi.fn(async () => ({ data: [] })),
  startPageTag: vi.fn(),
}))
vi.mock('@/lib/devices/badge-actions', () => ({ dismissBadgeRequest: vi.fn(), lookupConsoleSpace: vi.fn() }))
vi.mock('@/lib/devices/relay-actions', () => ({ listRelayDevicesForConsole: vi.fn(async () => ({ data: [] })), setConsoleRelay: vi.fn() }))
vi.mock('@/lib/devices/log-actions', () => ({ reportConsoleLog: vi.fn(async () => ({ data: undefined })) }))
vi.mock('@/lib/device/relay-transport', () => ({ openRelayTransport: vi.fn() }))
vi.mock('@/lib/device/flasher', () => ({ flashApp: vi.fn() }))
vi.mock('@/lib/device/screen-mirror', async (real) => ({
  ...(await real<typeof import('@/lib/device/screen-mirror')>()),
  ScreenMirror: class {
    clear() {}
    draw() {}
  },
}))

const { CyberUnicornConsole } = await import('./cyberunicorn-console')

// ── The simulated board ────────────────────────────────────────────────────────────────────────────

type Request = { id: number; cmd: string; args: Record<string, unknown> }
type Answer = { data: Record<string, unknown> } | { error: string; message: string } | 'unplug' | 'silent'
const enc = new TextEncoder()
const dec = new TextDecoder()

class SimulatedPort {
  readable: ReadableStream<Uint8Array> | null = null
  writable: WritableStream<Uint8Array> | null = null
  private ctl: ReadableStreamDefaultController<Uint8Array> | null = null
  private buffer = ''
  /** Every write_tag the page sent, in order. */
  writes: Request[] = []
  /** What the next write_tag answers. One entry per attempt. */
  script: Answer[] = []
  /** How many read_tag requests the page sent, and what the next one answers. */
  readCount = 0
  reads: Answer[] = []

  async open() {
    this.readable = new ReadableStream<Uint8Array>({ start: (c) => void (this.ctl = c) })
    this.writable = new WritableStream<Uint8Array>({ write: (chunk) => this.heard(dec.decode(chunk)) })
  }
  async close() {
    this.readable = null
    this.writable = null
  }
  async setSignals() {}
  getInfo() {
    return { usbVendorId: 0x1a86 }
  }

  private say(line: string) {
    this.ctl?.enqueue(enc.encode(`\n${line}\n`))
  }
  private heard(text: string) {
    this.buffer += text
    const lines = this.buffer.split('\n')
    this.buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('rpc ')) continue
      const req = JSON.parse(line.slice(4)) as Request
      const answer = this.answer(req)
      if (answer === 'silent') continue
      if (answer === 'unplug') {
        this.unplug()
        continue
      }
      this.say(`@rpc ${JSON.stringify('data' in answer ? { id: req.id, ok: true, data: answer.data } : { id: req.id, ok: false, error: answer.error, message: answer.message })}`)
    }
  }
  private answer(req: Request): Answer {
    if (req.cmd === 'system.status') return { data: { version: '0.1.3', wifi: { connected: false } } }
    if (req.cmd === 'system.caps') return { data: { commands: ['frequency.write_tag', 'frequency.read_tag'] } }
    if (req.cmd === 'hat.probe') return { data: { pn532: true } }
    if (req.cmd === 'frequency.write_tag') {
      this.writes.push(req)
      return this.script.shift() ?? { error: 'timeout', message: 'No card (43 polls: 0 no ack, 43 no card, 0 seen)' }
    }
    if (req.cmd === 'frequency.read_tag') {
      this.readCount++
      return this.reads.shift() ?? { error: 'timeout', message: 'No card (43 polls: 0 no ack, 43 no card, 0 seen)' }
    }
    return { error: 'unknown_command', message: '' }
  }
  /** The cable comes out: the port's streams go away and the browser says so. */
  unplug() {
    const ctl = this.ctl
    this.ctl = null
    this.readable = null
    this.writable = null
    try {
      ctl?.close()
    } catch {
      /* already closed */
    }
    for (const l of serial.listeners) l({ target: this } as unknown as Event)
  }
}

const serial = {
  listeners: new Set<(e: Event) => void>(),
  port: new SimulatedPort(),
  getPorts: async () => [serial.port],
  requestPort: async () => serial.port,
  addEventListener: (_t: string, l: (e: Event) => void) => void serial.listeners.add(l),
  removeEventListener: (_t: string, l: (e: Event) => void) => void serial.listeners.delete(l),
}

/** A good reply: the tag after the write, as the board read it back. */
const wrote = (uri: string | undefined, uid = '04:A2:1F:33:44:55:66'): Answer => ({ data: { uid, type: 'NTAG215', ntag: true, capacity: 504, ...(uri ? { uri } : {}) } })
const NO_CARD: Answer = { error: 'timeout', message: 'No card (43 polls: 0 no ack, 43 no card, 0 seen)' }

// ── Driving the page ───────────────────────────────────────────────────────────────────────────────

let root: Root
let host: HTMLElement

const text = () => host.textContent ?? ''
const button = (label: string) => [...host.querySelectorAll('button')].find((b) => b.textContent?.trim() === label) ?? null
async function until(what: string, cond: () => boolean) {
  for (let i = 0; i < 200; i++) {
    if (cond()) return
    await act(async () => void (await new Promise((r) => setTimeout(r, 10))))
  }
  throw new Error(`Timed out waiting for: ${what}\nThe page says: ${text().slice(0, 600)}`)
}
async function press(label: string) {
  await until(`the ${label} button`, () => !!button(label) && !button(label)!.disabled)
  await act(async () => button(label)!.click())
}
async function type(placeholder: string, value: string) {
  const input = host.querySelector<HTMLInputElement>(`input[placeholder="${placeholder}"]`)!
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function mount(withSerial = true) {
  if (withSerial) Object.defineProperty(navigator, 'serial', { value: serial, configurable: true })
  await act(async () => root.render(createElement(CyberUnicornConsole, { requests: [], spaces: [], initialSpace: SPACE })))
}
async function connect() {
  await press('Connect USB')
  await until('the board to be ready', () => !!button('Disconnect'))
}
async function cardsFor(handle: string) {
  await press('Cards')
  await type('Type their name or handle', handle)
}
const minted = (cardId = 'card-1', url = CARD_URL) => ({
  data: { cardId, spaceId: null, url, memberName: 'Local Member', cardNumber: 42, printed: 'No. 0042 · Founders edition', overridden: [] },
})

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  // jsdom has no canvas. The pixel art is decoration; the mirror is replaced above.
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as HTMLCanvasElement['getContext']
  serial.port = new SimulatedPort()
  serial.listeners.clear()
  startConsoleCard.mockReset().mockResolvedValue(minted())
  finishConsoleCard.mockReset().mockResolvedValue({ data: undefined })
  cancelConsoleCard.mockClear()
  unfinishedConsoleCards.mockReset().mockResolvedValue({ data: { cards: [] } })
  resumeUnfinishedCard.mockReset().mockResolvedValue(minted('card-9', NEW_URL))
  abandonUnfinishedCard.mockReset().mockResolvedValue({ data: undefined })
  startSpaceTag.mockClear()
  finishSpaceTag.mockClear()
  checkPlacardTap.mockReset().mockResolvedValue({ data: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(async () => {
  await act(async () => root.unmount())
  host.remove()
  delete (navigator as unknown as { serial?: unknown }).serial
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('a browser that cannot open a USB port', () => {
  it('says which browser to use and keeps the USB button off', async () => {
    await mount(false)
    expect(text()).toContain('USE CHROME OR EDGE')
    expect(text()).toContain('This browser cannot open a USB port. Open this page in Chrome or Edge on a computer.')
    expect(button('Connect USB')!.disabled).toBe(true)
    // The way to a board that is not on the cable stays open.
    expect(button('Connect Wi-Fi')!.disabled).toBe(false)
  })

  it('names Safari, and Firefox, and sends each to Chrome or Edge on a computer', async () => {
    const agent = vi.spyOn(window.navigator, 'userAgent', 'get')
    agent.mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15')
    await mount(false)
    expect(text()).toContain('Safari cannot open a USB port. Open this page in Chrome or Edge on a computer.')
    expect(button('Connect USB')!.disabled).toBe(true)
    // The firmware update needs the cable too, and says the same.
    await press('Update')
    expect(text()).toContain('Safari cannot open a USB port. Open this page in Chrome or Edge on a computer.')
    await act(async () => root.unmount())
    root = createRoot(host)
    agent.mockReturnValue('Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0')
    await mount(false)
    expect(text()).toContain('Firefox cannot open a USB port. Open this page in Chrome or Edge on a computer.')
    expect(button('Connect USB')!.disabled).toBe(true)
  })

  it('says what still works there: the Wi-Fi remote, which writes nothing', async () => {
    await mount(false)
    expect(text()).toContain('The Wi-Fi remote still works in this browser. It cannot write a tag or a card.')
  })
})

describe('a member card (simulated board)', () => {
  it('asks before anything is minted or sent to the board, and Cancel leaves no trace', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    await press('Program card')
    await until('the question', () => text().includes('Write a member card for @local-member?'))
    expect(text()).toContain('Whatever the card holds now is replaced.')
    expect(startConsoleCard).not.toHaveBeenCalled()
    expect(serial.port.writes).toEqual([])
    await press('Cancel')
    expect(text()).not.toContain('Write a member card for @local-member?')
    expect(startConsoleCard).not.toHaveBeenCalled()
    expect(serial.port.writes).toEqual([])
  })

  it('writes after the yes, checks the read-back, then locks the chip', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [wrote(CARD_URL)]
    await press('Program card')
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(serial.port.writes).toHaveLength(1)
    expect(serial.port.writes[0]!.args.url).toBe(CARD_URL)
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', '04:A2:1F:33:44:55:66', CARD_URL)
    expect(cancelConsoleCard).not.toHaveBeenCalled()
    expect(text()).toContain('Matches the link')
  })

  it('says so when the board gave no read-back, and still locks the chip', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [wrote(undefined)]
    await press('Program card')
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(text()).toContain('Not confirmed by the board')
    expect(finishConsoleCard).toHaveBeenCalledTimes(1)
  })

  it('does not lock a chip whose read-back is another link, and the retry writes the same card', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [wrote('https://example.test/what-the-tag-held-before'), wrote(CARD_URL)]
    await press('Program card')
    await press('Write card')
    await until('the mismatch', () => text().includes('does not hold this member’s link'))
    expect(text()).not.toContain('NAILED IT')
    expect(finishConsoleCard).not.toHaveBeenCalled()
    expect(cancelConsoleCard).not.toHaveBeenCalled()

    await press('Program card')
    await until('the question', () => text().includes('Finish the card for @local-member?'))
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    // One card was minted for the two attempts, and both carried its link.
    expect(startConsoleCard).toHaveBeenCalledTimes(1)
    expect(serial.port.writes.map((w) => w.args.url)).toEqual([CARD_URL, CARD_URL])
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', '04:A2:1F:33:44:55:66', CARD_URL)
  })

  it('keeps the card when the cable comes out mid-write, and finishes that same card after reconnecting', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = ['unplug']
    await press('Program card')
    await press('Write card')
    await until('the unplugged state', () => !!button('Connect USB') && text().includes('unplugged'))
    expect(finishConsoleCard).not.toHaveBeenCalled()
    expect(cancelConsoleCard).not.toHaveBeenCalled()
    expect(text()).toContain('The card for @local-member may or may not be written.')

    // Back on the cable. The first retry finds no card in time: a certain failure, but the first attempt
    // may have reached a chip, so the card is still not thrown away.
    serial.port.script = [NO_CARD, wrote(CARD_URL, '04:11:22:33:44:55:66')]
    await connect()
    await press('Program card')
    await until('the question', () => text().includes('Finish the card for @local-member?'))
    await press('Write card')
    await until('the timeout', () => text().includes('No card in 30 seconds'))
    expect(cancelConsoleCard).not.toHaveBeenCalled()

    await press('Program card')
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(startConsoleCard).toHaveBeenCalledTimes(1)
    expect(serial.port.writes.map((w) => w.args.url)).toEqual([CARD_URL, CARD_URL, CARD_URL])
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', '04:11:22:33:44:55:66', CARD_URL)
    expect(cancelConsoleCard).not.toHaveBeenCalled()
  })

  it('clears the mint after a certain failure on a first attempt, and the next try is a new card', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [NO_CARD, wrote('https://frequencylocal.com/c/zyxwvutsrqponmlkjihgfe')]
    await press('Program card')
    await press('Write card')
    await until('the timeout', () => text().includes('No card in 30 seconds'))
    expect(cancelConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', CARD_URL)

    startConsoleCard.mockResolvedValue(minted('card-2', 'https://frequencylocal.com/c/zyxwvutsrqponmlkjihgfe'))
    await press('Program card')
    await until('the question', () => text().includes('Write a member card for @local-member?'))
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(startConsoleCard).toHaveBeenCalledTimes(2)
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-2', '04:A2:1F:33:44:55:66', NEW_URL)
  })

  it('does not hand an interrupted card to a different member', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = ['unplug']
    await press('Program card')
    await press('Write card')
    await until('the unplugged state', () => !!button('Connect USB') && text().includes('unplugged'))

    serial.port.script = [wrote('https://frequencylocal.com/c/zyxwvutsrqponmlkjihgfe')]
    startConsoleCard.mockResolvedValue(minted('card-2', 'https://frequencylocal.com/c/zyxwvutsrqponmlkjihgfe'))
    await connect()
    await type('Type their name or handle', '@second-member')
    await press('Program card')
    await until('the question', () => text().includes('Write a member card for @second-member?'))
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(startConsoleCard).toHaveBeenCalledTimes(2)
    expect(startConsoleCard.mock.calls[1]![2]).toBe('@second-member')
    expect(serial.port.writes.at(-1)!.args.url).toBe('https://frequencylocal.com/c/zyxwvutsrqponmlkjihgfe')
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-2', '04:A2:1F:33:44:55:66', NEW_URL)
  })
})

describe('a check-in placard (simulated board)', () => {
  it('asks first, then lists the tag only when the read-back is the door link', async () => {
    await mount()
    await connect()
    serial.port.script = [wrote(DOOR_URL)]
    await press('Write placard')
    await until('the question', () => text().includes('Write Sample Studio’s check-in link to the tag?'))
    expect(startSpaceTag).not.toHaveBeenCalled()
    expect(serial.port.writes).toEqual([])
    await press('Write tag')
    await until('the phone test', () => text().includes('NOW TAP IT WITH A PHONE'))
    expect(serial.port.writes[0]!.args.url).toBe(DOOR_URL)
    expect(finishSpaceTag).toHaveBeenCalledTimes(1)
    expect(finishSpaceTag.mock.calls[0]!.slice(0, 3)).toEqual(['space-1', 'node-1', '04:A2:1F:33:44:55:66'])
  })

  it('does not list a tag whose read-back is another link, and stays ready to write again', async () => {
    await mount()
    await connect()
    serial.port.script = [wrote(DOOR_URL.replace('&m=nfc', '').replace('v1.sig', 'v1.old'))]
    await press('Write placard')
    await press('Write tag')
    await until('the mismatch', () => text().includes('does not hold the link that was sent'))
    expect(finishSpaceTag).not.toHaveBeenCalled()
    expect(text()).not.toContain('NOW TAP IT WITH A PHONE')
    expect(button('Write placard')!.disabled).toBe(false)
  })

  it('lists nothing when the cable comes out mid-write', async () => {
    await mount()
    await connect()
    serial.port.script = ['unplug']
    await press('Write placard')
    await press('Write tag')
    await until('the unplugged state', () => !!button('Connect USB') && text().includes('unplugged'))
    expect(finishSpaceTag).not.toHaveBeenCalled()
  })
})

// ── Round 5: the rest of the staff flow. Every board below is the SIMULATED port above. ─────────────

const LOCKED: Answer = { error: 'write_failed', message: 'Tag is locked' }
const NOT_NTAG: Answer = { error: 'write_failed', message: 'Not an NTAG21x tag' }
const read = (uri: string | undefined, kind?: string): Answer => ({ data: { uid: '04:A2:1F:33:44:55:66', type: 'NTAG215', ntag: true, ...(kind ? { kind } : {}), ...(uri ? { uri } : {}) } })

describe('reading a tag (simulated board)', () => {
  it('shows what a member card holds without showing its secret link', async () => {
    await mount()
    await connect()
    serial.port.reads = [read(CARD_URL, 'member card')]
    await press('Read a tag')
    await until('the read', () => text().includes('MEMBER CARD'))
    expect(text()).toContain('NTAG215')
    expect(text()).toContain('frequencylocal.com/c/...')
    expect(text()).not.toContain('abcdefghijklmnopqrstuv')
    // A read writes nothing and mints nothing.
    expect(serial.port.writes).toEqual([])
    expect(startConsoleCard).not.toHaveBeenCalled()
    expect(startSpaceTag).not.toHaveBeenCalled()
  })

  it('says a blank tag is blank, and a tag that never arrives is a plain retryable failure', async () => {
    await mount()
    await connect()
    serial.port.reads = [read(undefined)]
    await press('Read a tag')
    await until('the read', () => text().includes('TAG READ'))
    expect(text()).toContain('Nothing yet')
    expect(text()).toContain('Blank. Write a placard or a member card onto it.')
    await press('Write another')
    await press('Read a tag')
    await until('the timeout', () => text().includes('No card in 30 seconds'))
    expect(button('Read a tag')!.disabled).toBe(false)
  })
})

describe('what the board is sent (simulated board)', () => {
  it('one link per write and nothing else: no second record, no contact, no text', async () => {
    await mount()
    await connect()
    serial.port.script = [wrote(DOOR_URL)]
    await press('Write placard')
    await press('Write tag')
    await until('the phone test', () => text().includes('NOW TAP IT WITH A PHONE'))
    expect(serial.port.writes).toHaveLength(1)
    expect(Object.keys(serial.port.writes[0]!.args).sort()).toEqual(['label', 'timeout_ms', 'url'])
    expect(serial.port.writes[0]!.args.url).toBe(DOOR_URL)
  })
})

describe('a chip that cannot be written (simulated board)', () => {
  it('a locked tag is a definite failure: nothing is listed and the next tag can be written', async () => {
    await mount()
    await connect()
    serial.port.script = [LOCKED, wrote(DOOR_URL)]
    await press('Write placard')
    await press('Write tag')
    await until('the refusal', () => text().includes('That card is locked for good. Use a blank one.'))
    expect(finishSpaceTag).not.toHaveBeenCalled()
    expect(text()).not.toContain('NOW TAP IT WITH A PHONE')
    await press('Write placard')
    await press('Write tag')
    await until('the phone test', () => text().includes('NOW TAP IT WITH A PHONE'))
    expect(finishSpaceTag).toHaveBeenCalledTimes(1)
  })

  it('a chip that is not an NTAG leaves no card behind', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [NOT_NTAG]
    await press('Program card')
    await press('Write card')
    await until('the refusal', () => text().includes('That card is not an NTAG213, 215 or 216'))
    expect(finishConsoleCard).not.toHaveBeenCalled()
    expect(cancelConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', CARD_URL)
    expect(text()).not.toContain('NAILED IT')
  })
})

describe('Disconnect (simulated board)', () => {
  it('lets go of the board, switches the write buttons off and says how to get back', async () => {
    await mount()
    await connect()
    await press('Disconnect')
    await until('the idle screen', () => text().includes('PLUG IN THE UNICORN'))
    expect(button('Connect USB')!.disabled).toBe(false)
    expect(button('Write placard')!.disabled).toBe(true)
    expect(text()).toContain('Connect the Unicorn to write.')
    expect(serial.port.readable).toBeNull()
    // And back: the same page writes again without a reload.
    serial.port.script = [wrote(DOOR_URL)]
    await connect()
    await press('Write placard')
    await press('Write tag')
    await until('the phone test', () => text().includes('NOW TAP IT WITH A PHONE'))
    expect(serial.port.writes).toHaveLength(1)
  })

  it('asks before the page is left while a card is unfinished, and stops asking once it is finished', async () => {
    const leaving = () => {
      const e = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(e)
      return e.defaultPrevented
    }
    await mount()
    await connect()
    expect(leaving()).toBe(false)
    await cardsFor('@local-member')
    serial.port.script = [wrote('https://example.test/what-the-tag-held-before'), wrote(CARD_URL)]
    await press('Program card')
    await press('Write card')
    await until('the mismatch', () => text().includes('does not hold this member’s link'))
    expect(text()).toContain('The card for @local-member is not finished. Program it again before you reload or leave this page.')
    expect(leaving()).toBe(true)
    await press('Program card')
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(text()).not.toContain('is not finished')
    expect(leaving()).toBe(false)
  })

  it('does not forget a card that was left unfinished: after reconnecting it is finished, not minted again', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [wrote('https://example.test/what-the-tag-held-before'), wrote(CARD_URL)]
    await press('Program card')
    await press('Write card')
    await until('the mismatch', () => text().includes('does not hold this member’s link'))
    await press('Disconnect')
    await until('the idle screen', () => !!button('Connect USB'))
    await connect()
    await press('Program card')
    await until('the question', () => text().includes('Finish the card for @local-member?'))
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(startConsoleCard).toHaveBeenCalledTimes(1)
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', '04:A2:1F:33:44:55:66', CARD_URL)
    expect(cancelConsoleCard).not.toHaveBeenCalled()
  })
})

describe('a card that was started and not finished (simulated board)', () => {
  const LEFT: Leftover = { cardId: 'card-9', spaceId: null, spaceName: null, memberName: 'Local Member', memberHandle: 'local-member', printed: 'No. 0042 · Founders edition', startedAt: '2026-12-21T10:00:00Z' }
  const listOnce = (...lists: Leftover[][]) => {
    unfinishedConsoleCards.mockReset()
    for (const cards of lists.slice(0, -1)) unfinishedConsoleCards.mockResolvedValueOnce({ data: { cards } })
    unfinishedConsoleCards.mockResolvedValue({ data: { cards: lists[lists.length - 1]! } })
  }
  const list = () => host.querySelector('section[aria-label="Unfinished cards"]')

  it('after a reload the page lists the staffer’s unfinished card; without the board it can be abandoned, not finished', async () => {
    listOnce([LEFT])
    await mount()
    await until('the list', () => !!list())
    expect(list()!.textContent).toContain('@local-member')
    expect(list()!.textContent).toContain('Member card · No. 0042 · Founders edition')
    expect(list()!.textContent).toContain('To finish a card, connect the CyberUnicorn over USB with its reader on.')
    expect(button('Finish')!.disabled).toBe(true)
    expect(button('Abandon')!.disabled).toBe(false)
    // No link is shown, and none is kept in the browser.
    expect(text()).not.toContain('/c/')
    expect(window.localStorage.length + window.sessionStorage.length).toBe(0)
  })

  it('shows no list when nothing is unfinished', async () => {
    await mount()
    await connect()
    expect(unfinishedConsoleCards).toHaveBeenCalled()
    expect(list()).toBeNull()
  })

  it('names a Space card and its Space', async () => {
    listOnce([{ ...LEFT, spaceId: 'space-1', spaceName: 'Sample Studio' }])
    await mount()
    await until('the list', () => !!list())
    expect(list()!.textContent).toContain('Space card, Sample Studio')
  })

  it('finishes the same card with a new link: asks first, writes it, locks the chip, and makes no second card', async () => {
    listOnce([LEFT], [])
    await mount()
    await connect()
    serial.port.script = [wrote(NEW_URL)]
    await press('Finish')
    await until('the question', () => text().includes('Finish the card for @local-member?'))
    expect(text()).toContain('a card written with the link from before stops working')
    expect(resumeUnfinishedCard).not.toHaveBeenCalled()
    expect(serial.port.writes).toEqual([])
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(resumeUnfinishedCard).toHaveBeenCalledExactlyOnceWith(null, 'card-9')
    expect(serial.port.writes).toHaveLength(1)
    expect(serial.port.writes[0]!.args.url).toBe(NEW_URL)
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-9', '04:A2:1F:33:44:55:66', NEW_URL)
    expect(startConsoleCard).not.toHaveBeenCalled()
    expect(cancelConsoleCard).not.toHaveBeenCalled()
    expect(text()).toContain('No. 0042')
  })

  it('Cancel at the question changes nothing: the link is not replaced and nothing is sent to the board', async () => {
    listOnce([LEFT])
    await mount()
    await connect()
    await press('Finish')
    await until('the question', () => text().includes('Finish the card for @local-member?'))
    await press('Cancel')
    expect(resumeUnfinishedCard).not.toHaveBeenCalled()
    expect(serial.port.writes).toEqual([])
    expect(list()).not.toBeNull()
  })

  it('abandons the card on the server, says what that means, and sends nothing to the board', async () => {
    listOnce([LEFT], [])
    await mount()
    await connect()
    await press('Abandon')
    await until('the list to go', () => !list())
    expect(abandonUnfinishedCard).toHaveBeenCalledExactlyOnceWith(null, 'card-9')
    expect(text()).toContain('The unfinished card for @local-member is abandoned. If it was written to a card, that card no longer works.')
    expect(serial.port.writes).toEqual([])
    expect(startConsoleCard).not.toHaveBeenCalled()
    expect(resumeUnfinishedCard).not.toHaveBeenCalled()
  })

  it('says so when abandoning is refused, and keeps the card listed', async () => {
    listOnce([LEFT])
    abandonUnfinishedCard.mockResolvedValue({ error: 'Only Frequency staff can write cards.' })
    await mount()
    await connect()
    await press('Abandon')
    await until('the refusal', () => text().includes('Only Frequency staff can write cards.'))
    expect(list()).not.toBeNull()
  })

  it('typing the same member again does not make a second card: the refusal is shown with the card to finish or abandon', async () => {
    listOnce([], [LEFT])
    startConsoleCard.mockResolvedValue({ error: 'You started a member card for @local-member and it was never finished. Finish it or abandon it under Unfinished cards first.' })
    await mount()
    await connect()
    await cardsFor('@local-member')
    expect(list()).toBeNull()
    await press('Program card')
    await press('Write card')
    await until('the refusal', () => text().includes('it was never finished'))
    await until('the list', () => !!list())
    expect(serial.port.writes).toEqual([])
    expect(button('Finish')!.disabled).toBe(false)
  })

  it('a failed write while finishing never deletes the card: it stays listed and the next try gets a fresh link', async () => {
    listOnce([LEFT])
    resumeUnfinishedCard.mockReset().mockResolvedValueOnce(minted('card-9', NEW_URL)).mockResolvedValueOnce(minted('card-9', CARD_URL))
    await mount()
    await connect()
    serial.port.script = [NO_CARD, wrote(CARD_URL)]
    await press('Finish')
    await press('Write card')
    await until('the failure', () => text().includes('may or may not be written'))
    expect(cancelConsoleCard).not.toHaveBeenCalled()
    expect(finishConsoleCard).not.toHaveBeenCalled()
    await until('the list again', () => !!list())
    await press('Finish')
    await press('Write card')
    await until('the result', () => text().includes('NAILED IT'))
    expect(resumeUnfinishedCard).toHaveBeenCalledTimes(2)
    expect(serial.port.writes.map((w) => w.args.url)).toEqual([NEW_URL, CARD_URL])
    expect(finishConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-9', '04:A2:1F:33:44:55:66', CARD_URL)
    expect(startConsoleCard).not.toHaveBeenCalled()
  })

  it('says so when the card was finished or abandoned in another tab meanwhile, and writes nothing', async () => {
    listOnce([LEFT], [])
    resumeUnfinishedCard.mockReset().mockResolvedValue({ error: 'That card is no longer unfinished. It was finished, abandoned or switched off, maybe from another tab.' })
    await mount()
    await connect()
    await press('Finish')
    await press('Write card')
    await until('the answer', () => text().includes('That card is no longer unfinished.'))
    expect(serial.port.writes).toEqual([])
    await until('the list to go', () => !list())
  })

  it('says so when another console took the card over while this one was writing', async () => {
    listOnce([LEFT])
    finishConsoleCard.mockResolvedValue({ error: 'This card was taken over from another console after this one started, so the card just written holds a link that no longer works.' } as never)
    await mount()
    await connect()
    serial.port.script = [wrote(NEW_URL)]
    await press('Finish')
    await press('Write card')
    await until('the answer', () => text().includes('taken over from another console'))
  })

  it('a first write that definitely failed clears its own card by the link this page wrote', async () => {
    await mount()
    await connect()
    await cardsFor('@local-member')
    serial.port.script = [NO_CARD]
    await press('Program card')
    await press('Write card')
    await until('the failure', () => cancelConsoleCard.mock.calls.length > 0)
    expect(cancelConsoleCard).toHaveBeenCalledExactlyOnceWith(null, 'card-1', CARD_URL)
  })
})

describe('the saved link check after a write (simulated board, simulated phone)', () => {
  // The phone is SIMULATED: checkPlacardTap is the server's answer to "did a tap land", mocked here.
  // Only the page's own poll clock is faked, so five minutes pass in a moment.
  const HIT = { data: { name: 'Local Member', at: '2026-12-21T12:00:00.000Z' } }
  async function toPhoneTest() {
    await mount()
    await connect()
    serial.port.script = [wrote(DOOR_URL)]
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] })
    await press('Write placard')
    await press('Write tag')
    await until('the phone test', () => text().includes('NOW TAP IT WITH A PHONE'))
  }
  const pass = (ms: number) =>
    act(async () => {
      vi.advanceTimersByTime(ms)
      await Promise.resolve()
    })

  it('waits, then shows the check-in the moment a tap lands', async () => {
    await toPhoneTest()
    await pass(3000)
    expect(checkPlacardTap).toHaveBeenCalledTimes(1)
    expect(checkPlacardTap.mock.calls[0]![0]).toBe('node-1')
    expect(text()).toContain('NOW TAP IT WITH A PHONE')
    checkPlacardTap.mockResolvedValue(HIT)
    await pass(3000)
    await until('the check-in', () => text().includes('CHECKED IN'))
    expect(text()).toContain('Local Member just checked in at Sample Studio from the placard.')
  })

  it('says so when the page cannot ask whether the tap landed, keeps asking, and recovers', async () => {
    await toPhoneTest()
    checkPlacardTap.mockResolvedValue({ error: 'Only Frequency staff can check a placard.' })
    await pass(3000)
    await until('the refusal', () => text().includes('Could not check for the tap: Only Frequency staff can check a placard.'))
    expect(text()).toContain('NOW TAP IT WITH A PHONE')
    checkPlacardTap.mockRejectedValue(new Error('fetch failed'))
    await pass(3000)
    await until('the lost connection', () => text().includes('Could not reach Frequency to check for the tap.'))
    checkPlacardTap.mockReset().mockResolvedValue(HIT)
    await pass(3000)
    await until('the check-in', () => text().includes('CHECKED IN'))
  })

  it('stops after five minutes and says so, with a way to keep waiting and a way on', async () => {
    await toPhoneTest()
    await pass(5 * 60 * 1000 + 6000)
    await until('the timeout', () => text().includes('NO TAP YET'))
    expect(text()).toContain('No phone tap landed in 5 minutes.')
    const asked = checkPlacardTap.mock.calls.length
    await pass(30000)
    expect(checkPlacardTap.mock.calls.length).toBe(asked)
    expect(button('Skip the phone test')).not.toBeNull()
    await press('Keep waiting')
    await until('the wait', () => text().includes('NOW TAP IT WITH A PHONE'))
    checkPlacardTap.mockResolvedValue(HIT)
    await pass(3000)
    await until('the check-in', () => text().includes('CHECKED IN'))
  })

  it('reads the tag back on the board and says whether it holds the saved link', async () => {
    await toPhoneTest()
    serial.port.reads = [read(DOOR_URL, 'venue check-in')]
    await press('Read the tag back')
    await until('the match', () => text().includes('Matches the saved link'))
    expect(text()).toContain('NOW TAP IT WITH A PHONE')
    expect(serial.port.readCount).toBe(1)
    // Reading back writes nothing and lists nothing a second time.
    expect(serial.port.writes).toHaveLength(1)
    expect(finishSpaceTag).toHaveBeenCalledTimes(1)

    serial.port.reads = [read('https://example.test/another-tag')]
    await press('Read the tag back')
    await until('the mismatch', () => text().includes('That tag does not hold the saved link.'))
    expect(text()).not.toContain('Matches the saved link')
    expect(text()).toContain('NOW TAP IT WITH A PHONE')

    serial.port.reads = [read(undefined)]
    await press('Read the tag back')
    await until('the blank tag', () => text().includes('That tag is blank.'))

    await press('Read the tag back')
    await until('the timeout', () => text().includes('No card in 30 seconds'))
    expect(button('Skip the phone test')).not.toBeNull()
  })

  it('keeps the written placard when the cable comes out during the phone test, and says it is saved', async () => {
    await toPhoneTest()
    await act(async () => serial.port.unplug())
    await until('the unplugged state', () => !!button('Connect USB'))
    expect(text()).toContain('The tag was written and saved before the cable came out.')
    expect(finishSpaceTag).toHaveBeenCalledTimes(1)
  })
})
