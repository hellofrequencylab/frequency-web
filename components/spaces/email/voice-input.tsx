'use client'

import { createContext, useEffect, useRef, useState } from 'react'
import { Mic } from 'lucide-react'
import { Button } from '@/components/ui/button'

// VOICE TO DRAFT (EMAIL-161, plan 5.3). Hold the mic (or tap it, or press it with a key) and speak; the words
// land in the Tell Vera box, where the owner reads them before Draft it. The phone or browser turns speech into
// text (the Web Speech API); nothing is recorded or stored by us. Hidden where the browser cannot listen.

/** Whether Hold to speak shows in the Tell Vera box (EMAIL_VOICE_DRAFT_ENABLED, read on the server). */
export const VoiceDraftOn = createContext(false)

/** Server pages switch it on by wrapping the box: a provider component, since a context object cannot cross the server boundary. */
export function VoiceDraft({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <VoiceDraftOn value={on}>{children}</VoiceDraftOn>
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

export function VoiceInput({ onText, disabled }: { onText: (text: string) => void; disabled?: boolean }) {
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

  function stop() {
    rec.current?.stop()
  }

  if (!supported) return null

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant={listening ? 'primary' : 'secondary'}
        disabled={disabled}
        aria-pressed={listening}
        className="min-h-11 select-none"
        onPointerDown={() => {
          held.current = true
          start()
        }}
        onPointerUp={() => {
          if (held.current) stop()
          held.current = false
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            if (listening) stop()
            else start()
          }
        }}
      >
        <Mic className="size-4" aria-hidden />
        {listening ? 'Listening, let go when done' : 'Hold to speak'}
      </Button>
      <span role="status" className="text-meta text-muted">{note ?? ''}</span>
    </div>
  )
}
