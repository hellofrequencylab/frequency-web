'use client'

import { useMemo, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'
import { ProgressTrack } from '@/components/ui/progress-track'
import { Select } from '@/components/ui/select'
import { ICONS, KINDS, MAX_PARTS, MAX_STEPS, blankPart, buildMap, starter, styledMap, type Answers, type Kind, type Part } from '@/lib/mindmap-studio/guide'
import type { Mindmap } from '@/lib/mindmap-studio/model'
import type { SpaceColor } from '@/lib/mindmap-studio/space-colors'
import { MapCanvas } from './canvas'

const field = 'mt-1.5'
const label = 'block text-body-sm font-semibold'
const pick = 'min-h-11 rounded-card border px-4 py-3 text-left transition-colors '
const on = 'border-primary bg-primary-bg text-text'
const off = 'border-border bg-surface-elevated text-text hover:border-primary'

/** Questions on one side, the map drawing itself on the other. Every answer starts from a suggestion. */
export function Guide({ first, colors, onDone, onNotes, onCancel, canvas, anyColor = false }: {
  first?: Answers; colors: SpaceColor[]; onDone: (map: Mindmap) => void; onNotes?: () => void; onCancel?: () => void
  /** Where the live map is drawn. Guest pages pass the public renderer. */
  canvas?: string
  /** Guests have no Space colors, so they pick any brand color instead. */
  anyColor?: boolean
}) {
  const [answers, setAnswers] = useState<Answers>(first ?? starter('business'))
  const [step, go] = useState(first ? 1 : 0)
  const info = KINDS[answers.kind]
  const set = (more: Partial<Answers>) => setAnswers(a => ({ ...a, ...more }))
  const setPart = (i: number, more: Partial<Part>) => set({ parts: answers.parts.map((p, j) => j === i ? { ...p, ...more } : p) })
  const built = useMemo(() => {
    try { const doc = buildMap(answers); return { doc, map: styledMap(doc) } } catch (e) { return { error: e instanceof Error ? e.message : 'Check your answers.' } }
  }, [answers])
  // Kind, name, sides, parts, one step for each part, then colors.
  const total = 5 + answers.parts.length
  const at = step - 4
  const current = answers.parts[at]
  const blocked = (step === 1 && !answers.name.trim()) || (step === 3 && !answers.parts.some(p => p.name.trim())) || (current && step > 3 && !current.name.trim())
  const last = step === total - 1
  const move = (i: number, by: -1 | 1) => {
    const parts = [...answers.parts]; [parts[i], parts[i + by]] = [parts[i + by], parts[i]]; set({ parts })
  }
  const next = () => {
    if (step === 3) set({ parts: answers.parts.filter(p => p.name.trim()) })
    if (last) { if (built.doc) onDone(built.doc) } else go(step + 1)
  }
  const spare = info.parts.filter(p => !answers.parts.some(have => have.name === p.name))
  return (
    <div className="@container"><div className="grid items-start gap-6 @2xl:grid-cols-[minmax(0,19rem)_minmax(0,1fr)]">
      <form className="min-w-0 space-y-5 rounded-card bg-surface p-4 sm:p-6" onSubmit={e => { e.preventDefault(); if (!blocked) next() }}>
        <div className="flex items-center gap-3">
          <div className="flex-1"><ProgressTrack value={step + 1} max={total} label={'Question ' + (step + 1) + ' of ' + total} /></div>
          <span className="text-meta text-muted">{step + 1} of {total}</span>
        </div>

        {step === 0 && <fieldset className="space-y-3">
          <legend className="text-card-title font-semibold">What do you want to map?</legend>
          <div className="grid gap-2">{(Object.keys(KINDS) as Kind[]).map(kind =>
            <button key={kind} type="button" aria-pressed={answers.kind === kind} className={pick + (answers.kind === kind ? on : off)}
              onClick={() => { if (kind !== answers.kind) setAnswers({ ...starter(kind), name: answers.name, about: answers.about, color: answers.color }) }}>
              <b className="block">{KINDS[kind].label}</b><span className="text-body-sm text-muted">{KINDS[kind].hint}</span>
            </button>)}</div>
        </fieldset>}

        {step === 1 && <div className="space-y-4">
          <h2 className="text-card-title font-semibold">{info.namePrompt}</h2>
          <label className={label}>Name<Input className={field} value={answers.name} maxLength={60} autoFocus onChange={e => set({ name: e.target.value })} /></label>
          <label className={label}>Describe it in a sentence or two
            <Textarea className={field} rows={3} maxLength={600} value={answers.about} onChange={e => set({ about: e.target.value })} /></label>
        </div>}

        {step === 2 && <div className="space-y-4">
          <h2 className="text-card-title font-semibold">Who is on each side?</h2>
          <p className="text-body-sm text-muted">Your map shows what each side does.</p>
          {(['Who is it for?', 'Who makes it happen?'] as const).map((q, i) =>
            <label key={q} className={label}>{q}<Input className={field} value={answers.sides[i]} maxLength={40}
              onChange={e => set({ sides: i ? [answers.sides[0], e.target.value] : [e.target.value, answers.sides[1]] })} /></label>)}
        </div>}

        {step === 3 && <div className="space-y-4">
          <h2 className="text-card-title font-semibold">{info.partsPrompt}</h2>
          <p className="text-body-sm text-muted">Choose up to {MAX_PARTS}, in the order they happen. Rename any of them.</p>
          <ol className="space-y-2">{answers.parts.map((p, i) => <li key={i} className="flex items-center gap-1">
            <Input value={p.name} maxLength={40} aria-label={'Part ' + (i + 1)} placeholder="Name this part" onChange={e => setPart(i, { name: e.target.value })} />
            <Button type="button" variant="ghost" size="sm" aria-label={'Move ' + (p.name || 'part') + ' up'} disabled={!i} onClick={() => move(i, -1)}><ArrowUp size={16} /></Button>
            <Button type="button" variant="ghost" size="sm" aria-label={'Move ' + (p.name || 'part') + ' down'} disabled={i === answers.parts.length - 1} onClick={() => move(i, 1)}><ArrowDown size={16} /></Button>
            <Button type="button" variant="ghost" size="sm" aria-label={'Remove ' + (p.name || 'part')} disabled={answers.parts.length === 1} onClick={() => set({ parts: answers.parts.filter((_, j) => j !== i) })}><Trash2 size={16} /></Button>
          </li>)}</ol>
          {answers.parts.length < MAX_PARTS && <div className="flex flex-wrap gap-2">
            {spare.map(p => <Button key={p.name} type="button" size="sm" variant="secondary" onClick={() => set({ parts: [...answers.parts, { ...p }] })}><Plus size={15} />{p.name}</Button>)}
            <Button type="button" size="sm" variant="ghost" onClick={() => set({ parts: [...answers.parts, blankPart()] })}><Plus size={15} />Your own</Button>
          </div>}
        </div>}

        {current && step > 3 && <div key={at} className="space-y-4">
          <h2 className="text-card-title font-semibold [overflow-wrap:anywhere]">What happens in {current.name || 'this part'}?</h2>
          <label className={label}>In one short sentence<Input className={field} value={current.story} maxLength={90} onChange={e => setPart(at, { story: e.target.value })} /></label>
          {([['left', 'leftSteps', 0], ['right', 'rightSteps', 1]] as const).map(([key, steps, i]) => <fieldset key={key} className="space-y-2 border-t border-border pt-3">
            <label className={label}>What does this side do? <span className="font-normal text-muted">{answers.sides[i]}</span>
              <Input className={field} value={current[key]} maxLength={50} onChange={e => setPart(at, { [key]: e.target.value })} /></label>
            <label className="block text-meta text-muted">Steps, one on each line (up to {MAX_STEPS})
              <Textarea className={field} rows={3} value={current[steps].join('\n')} onChange={e => setPart(at, { [steps]: e.target.value.split('\n') })} /></label>
          </fieldset>)}
          <label className={label}>Icon<Select wrapperClassName={field} value={current.icon} onChange={e => setPart(at, { icon: e.target.value })}>
            {ICONS.map(([name, text]) => <option key={name} value={name}>{text}</option>)}</Select></label>
        </div>}

        {last && <fieldset className="space-y-3">
          <legend className="text-card-title font-semibold">Which colors should it use?</legend>
          <div className="grid gap-2">
            <button type="button" aria-pressed={!answers.color} className={pick + (answers.color ? off : on)} onClick={() => set({ color: undefined })}>Frequency colors</button>
            {colors.map(s => <button key={s.id} type="button" aria-pressed={answers.color === s.color} className={pick + 'flex items-center gap-3 ' + (answers.color === s.color ? on : off)} onClick={() => set({ color: s.color })}>
              <span aria-hidden className="size-5 shrink-0 rounded-pill" style={{ background: s.color }} />{s.name}
            </button>)}
          </div>
          {anyColor && <label className={pick + 'flex cursor-pointer items-center gap-3 ' + (answers.color ? on : off)}>
            <Input type="color" className="size-8 shrink-0 cursor-pointer rounded-pill border-0 bg-transparent p-0"
              onChange={e => set({ color: e.target.value })} />
            <span><b className="block">Your brand color</b><span className="text-body-sm text-muted">The whole map is drawn in shades of it.</span></span>
          </label>}
          {!colors.length && !anyColor && <p className="text-body-sm text-muted">Set a brand color on your Space to draw maps in it.</p>}
        </fieldset>}

        {built.error && <p role="alert" className="text-body-sm">{built.error}</p>}
        <div className="flex flex-wrap items-center gap-2">
          {step > 0 && <Button type="button" variant="secondary" onClick={() => go(step - 1)}><ArrowLeft size={17} />Back</Button>}
          <Button type="submit" disabled={blocked || (last && !built.doc)}>{last ? 'Finish my map' : 'Next'}{!last && <ArrowRight size={17} />}</Button>
          {onCancel && <Button type="button" variant="ghost" onClick={onCancel}>Cancel</Button>}
        </div>
        {step === 0 && onNotes && <p className="border-t border-border pt-3 text-body-sm text-muted">Already have notes or a saved map file?{' '}
          <button type="button" className="min-h-11 font-semibold text-primary underline" onClick={onNotes}>Start from notes</button></p>}
      </form>
      <div className="min-w-0 @2xl:sticky @2xl:top-24">
        {built.map && <MapCanvas map={built.map} src={canvas} className="h-[clamp(30rem,72vh,52rem)]" />}
        <p className="mt-2 text-meta text-muted">These are suggestions until you change them. Switch between Exchange, Cycle, Orbit and Tree at any time.</p>
      </div>
    </div></div>
  )
}
