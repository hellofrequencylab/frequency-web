// @vitest-environment jsdom
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'
import { taskOrder } from '@/lib/apps/task-index'
import { ToolGuide } from './guide'
import { ToolDirectory } from './directory'
import { checklists } from './checklists'
import { guideId, guides, limited, offers, toolPath } from './offers'
import { isStarterApp, starterPlan } from '@/lib/starter-plans/plans'

vi.mock('next/link', () => ({ default: 'a' }))

it('renders every catalog task with a distinct reachable destination and a public illustration', () => {
  const node = document.createElement('div')
  node.innerHTML = renderToStaticMarkup(<ToolDirectory />)
  const links = [...node.querySelectorAll('article a')].map((a) => a.getAttribute('href'))
  const labels = [...node.querySelectorAll<HTMLAnchorElement>('article a[aria-label]')]
  expect(labels.filter(a => a.textContent?.trim() === 'Details')).toHaveLength(4)
  for (const link of labels) {
    expect(link.getAttribute('aria-label')).toContain(link.textContent!.trim())
  }
  expect(taskOrder).toHaveLength(27)
  expect(new Set(taskOrder.map(toolPath)).size).toBe(27)
  for (const id of taskOrder) expect(links).toContain(toolPath(id))
  expect(node.querySelectorAll('article svg[viewBox="0 0 320 180"]')).toHaveLength(27)
})
it('keeps custom editors and unknown paths out of the guide route', () => {
  for (const slug of ['mindmap', 'qr', 'unknown', 'constructor', '../apps', 'events/private', '__proto__'])
    expect(guideId(slug)).toBeUndefined()
})
it('serves useful examples and portable checklists without inviting restricted purchases', () => {
  expect(guides).toHaveLength(25)
  expect(guides.filter(limited)).toEqual(['hunt', 'guide', 'device', 'market'])
  for (const id of guides) {
    const node = document.createElement('div')
    node.innerHTML = renderToStaticMarkup(<ToolGuide id={id} />)
    expect(node.querySelector('h1')?.textContent).toBe(offers[id][1])
    if (isStarterApp(id)) {
      // The six starter-plan apps trade the three ticks for a fill-in plan (LIVE-5112).
      expect(node.querySelector('progress')).toBeTruthy()
      expect(node.textContent).toContain(starterPlan(id).title)
      expect(node.textContent).toContain('Email me my plan')
    } else {
      expect(node.querySelectorAll('input[type=checkbox]')).toHaveLength(3)
      expect(decodeURIComponent(node.querySelector('a[download]')!.getAttribute('href')!)).toContain(
        checklists[id][3],
      )
    }
    expect(node.querySelector('a[href="/help"]')).toBeTruthy()
    expect(node.querySelector('a[href^="/build"]')).toBeNull()
    if (limited(id)) expect(node.querySelector('a[href^="/pricing"],a[href="/apps"]')).toBeNull()
  }
})
