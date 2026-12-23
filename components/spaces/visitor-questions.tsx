'use client'

import { needsPersonalReview } from '@/lib/concierge/question-review'
import { useState } from 'react'
import { Field, Input } from '@/components/ui/field'
import { Button } from '@/components/ui/button'

export type PublicAnswer = { question: string; answer: string }
export type AnswerSource = { name: string; href: string }

const words = (text: string) => text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[\p{L}\p{N}]{2,}/gu) ?? []
const noise = new Set('how where what the that can could when for do this your does you are and there please with is am be at an to by in on or of if it as my me we was will would should'.split(' '))

// Keep the wording and source together. Never synthesize an answer or send the search string.
export function suggestedAnswers(answers: PublicAnswer[], query: string) {
  const options = answers.filter(row=>row.question.trim() && row.answer.trim())
  const terms = [...new Set(words(query).filter(word=>!noise.has(word)))]
  if (!query.trim()) return options
  if (!terms.length) return []
  return options.map(row=>{
    const title=words(row.question)
    const body=words(row.answer)
    const score=terms.reduce((sum,term)=>sum+(title.some(w=>w.startsWith(term))?3:body.some(w=>w.startsWith(term))?1:0),0)
    return {row,score}
  }).filter(match=>match.score>0).sort((a,b)=>b.score-a.score).map(match=>match.row)
}

export function VisitorQuestions({answers,source,disabled,onAsk,hasDraft,savedQuery,onQuery}:{
  /** Who published the answers, and where they are published. */
  source?: AnswerSource
  savedQuery?: string
  onQuery?: (value: string) => void
  answers: PublicAnswer[]
  disabled: boolean
  onAsk: (question:string)=>void
  hasDraft: boolean
}) {
  const [localQuery, setLocalQuery] = useState('')
  const query = savedQuery ?? localQuery
  const setQuery = onQuery ?? setLocalQuery
  const [expanded, show] = useState(false)
  const personal = needsPersonalReview(query)
  const results = personal ? [] : suggestedAnswers(answers,query)
  return <section className="mt-5 space-y-3 rounded-card bg-surface-elevated p-4" aria-label="Concierge">
    <Field label="Find an answer from this Space">
      <Input className="w-full" type="search" value={query} onChange={e=>{setQuery(e.target.value);show(false)}} maxLength={240} placeholder="Ask about parking, classes or access" />
    </Field>
    <p role="status" className="text-meta text-muted">{personal
      ? 'Ask the team to check your request. Leave passwords and payment details out of your message.'
      : results.length
      ? results.length+(results.length===1?' published answer':' published answers')
      : 'No matching answers. You can send your question to the team below.'}</p>
    {results.slice(0,expanded?results.length:3).map(({question,answer},i)=>
      <details key={query+question+i} className="text-body-sm text-text">
        <summary className="cursor-pointer break-words py-2 font-semibold">{question}</summary>
        <p className="whitespace-pre-wrap break-words pb-3 text-muted">{answer}</p>
        {source && <p className="pb-3 text-meta text-muted">
          Published by {source.name}. <a className="font-semibold text-primary underline" href={source.href}>See it on their page</a>
        </p>}
      </details>)}
    {results.length>3 && <Button type="button" variant="secondary" size="sm" aria-expanded={expanded} onClick={()=>show(!expanded)}>{expanded?'Show fewer':'Show all answers'}</Button>}
    {personal && (
      <Button type="button" variant="secondary" onClick={() => onAsk('')} disabled={disabled}>
        {hasDraft ? 'Return to your message' : 'Write to the team'}
      </Button>
    )}
    {!personal && !!query.trim() && <div className="space-y-2">
      <Button type="button" variant="secondary" onClick={()=>onAsk(query.trim())} disabled={disabled}>
        {hasDraft?'Return to your message':'Use this question in a message'}
      </Button>
      <p className="text-meta text-muted">{hasDraft?'Your existing draft stays intact. ':''}Only the form below sends a message.</p>
    </div>}
  </section>
}
