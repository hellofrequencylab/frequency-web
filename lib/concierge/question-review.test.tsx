import { expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { VisitorQuestions } from '@/components/spaces/visitor-questions'
import { needsPersonalReview } from './question-review'

it.each([
  'Order #314159', 'booking ID 9191', 'verification code 321', 'login code 0212',
  'p\u200Basscode', '０１２３ ４５６７ ８９０１ ２３４５', '(760) 555-0199', 'member@example.test',
])('offers a blank handoff instead of copying private details for %s', detail => {
  const html = renderToStaticMarkup(<VisitorQuestions savedQuery={'Parking ' + detail} disabled={false}
    hasDraft={false} answers={[{ question: 'Parking', answer: 'Use the north entrance.' }]} onAsk={() => {}} />)
  expect(html).toContain('Write to the team')
  expect(html).not.toContain('Use this question in a message')
  expect(html).not.toContain('Use the north entrance')
})

it.each(['What is your refund policy?', 'Where is parking?', 'What is the booking policy?'])(
  'keeps general questions searchable for %s', question => expect(needsPersonalReview(question)).toBe(false))
