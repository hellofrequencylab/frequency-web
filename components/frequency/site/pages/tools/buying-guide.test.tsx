// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import { taskOrder } from '@/lib/apps/task-index'
import { stories } from '../app-studio/app-stories'
import { BuyingGuide } from './buying-guide'

it('gives each app a distinct answer, and uses its real plan or availability', () => {
  const questions = new Set<string>()
  for (const id of taskOrder) {
    const node = document.createElement('div')
    node.innerHTML = renderToStaticMarkup(<BuyingGuide id={id} />)
    const items = node.querySelectorAll('details')
    expect(items).toHaveLength(2)
    expect(items[1].querySelector('p')?.textContent).toBe(stories[id].access)
    const question = items[0].querySelector('summary')!
    questions.add(question.textContent!)
    question.click()
    expect(items[0].open).toBe(true)
    expect(items[0].querySelector('p')?.textContent?.length).toBeGreaterThan(45)
  }
  expect(questions.size).toBe(27)
})
