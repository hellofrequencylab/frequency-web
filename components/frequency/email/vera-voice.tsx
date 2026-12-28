'use client'

import { createContext, use, useEffect, useRef, useState } from 'react'
import { Icon } from './icons'

// HOLD TO SPEAK IN TELL VERA (EMAIL-161, plan 5.3, in the Email app since EMAIL-205). Hold the mic (or tap it, or
// press Enter or Space on it) and speak; the words land in the Tell Vera box, where the owner reads them before
// Draft it. The browser turns speech into text (the Web Speech API); nothing is recorded or stored by us. Hidden
// where the browser cannot listen, and behind EMAIL_VOICE_DRAFT_ENABLED (read on the server, passed down here).

const EmailVoiceOn = createContext(false)

/** The Home page switches it on by wrapping the screen (a context cannot cross the server boundary on its own). */
export function EmailVoice({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <EmailVoiceOn value={on}>{children}</EmailVoiceOn>
}

interface Recognition {
  lang: string
  interimResults: boolean
  continuous: boolean
  start(): void
  stop(): void
  onresult: ((e: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null
  onend: (() => void) | null
  onerror: ((e: { error: string }) => void) | null
}
type RecognitionCtor = new () => Recognition

function recognitionCtor(): RecognitionCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

/** The mic beside Draft it. `onText` gets each finished phrase. */
export function VeraVoice({ onText, disabled, phone }: { onText: (text: string) => void; disabled?: boolean; phone?: boolean }) {
  const on = use(EmailVoiceOn)
  const [supported, setSupported] = useState(false)
  const [listening, setListening] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const rec = useRef<Recognition | null>(null)
  const held = useRef(false)

  useEffect(() => {
    const t = setTimeout(() => setSupported(!!recognitionCtor()), 0)
    return () => {
      clearTimeout(t)
      rec.current?.stop()
    }
  }, [])

  function start() {
    const Ctor = recognitionCtor()
    if (!Ctor || listening) return
    const r = new Ctor()
    r.lang = navigator.language || 'en-US'
    r.interimResults = false
    r.continuous = true
    r.onresult = (e) => {
      let said = ''
      for (let i = e.resultIndex; i < e.results.length; i++) if (e.results[i].isFinal) said += e.results[i][0].transcript
      if (said.trim()) onText(said.trim())
    }
    r.onerror = (e) => setNote(e.error === 'not-allowed' ? 'Allow the microphone to speak your email.' : 'Could not hear that. Try again.')
    r.onend = () => setListening(false)
    rec.current = r
    setNote(null)
    setListening(true)
    r.start()
  }

  if (!on || !supported) return null
  return (
    <>
      <button
        type="button"
        className={phone ? (listening ? 'ib t ask' : 'ib t') : listening ? 'ib ask' : 'ib'}
        aria-label={listening ? 'Listening, let go when done' : 'Hold to speak'}
        aria-pressed={listening}
        disabled={disabled}
        onPointerDown={() => {
          held.current = true
          start()
        }}
        onPointerUp={() => {
          if (held.current) rec.current?.stop()
          held.current = false
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            if (listening) rec.current?.stop()
            else start()
          }
        }}
      >
        <Icon name="mic" />
      </button>
      {note && <span className="t2 em-vnote" role="status">{note}</span>}
    </>
  )
}
