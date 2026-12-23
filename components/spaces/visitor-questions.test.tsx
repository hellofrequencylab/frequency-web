import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { suggestedAnswers, VisitorQuestions } from './visitor-questions'

const rows=[
  {question:'Is the café open?',answer:'The café is beside the parking lot.'},
  {question:'Where is parking?',answer:'Use the north entrance.'},
  {question:'Draft',answer:' '},
]
describe('public questions',()=>{
  it('keeps sources intact and ranks the question above a mention in an answer',()=>{
    expect(suggestedAnswers(rows,'Where can I park?')).toEqual([rows[1],rows[0]])
    expect(suggestedAnswers(rows,'Cafe')).toEqual([rows[0]])
    expect(suggestedAnswers([{ question: 'Where is the entrance?', answer: 'Courtyard' }], 'Is equipment included?')).toEqual([])
    expect(suggestedAnswers(rows,'Dates')).toEqual([])
    expect(suggestedAnswers(rows,'')).toHaveLength(2)
  })
  it('renders plain text and no contact or send action until the visitor chooses the form',()=>{
    const html=renderToStaticMarkup(<VisitorQuestions disabled={false} hasDraft={false}
      answers={[{question:'Parking',answer:'<script>alert(1)</script>'}]} onAsk={()=>{throw Error('unexpected')}}/>)
    expect(html).toContain('&lt;script&gt;')
    expect(html).not.toMatch(/<script|type="submit"|<form/)
  })
})
