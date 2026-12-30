// @vitest-environment jsdom
import { expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { CalendarSuite } from './calendar-suite'

vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/task-actions', () => ({}))
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/entry-actions', () => ({}))
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/entry-record-actions', () => ({}))
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/plan-actions', () => ({}))
vi.mock('@/app/(main)/spaces/[slug]/settings/calendar/pencil-actions', () => ({}))
vi.mock('@/components/spaces/vera-calendar-box', () => ({ VeraCalendarBox: () => null }))

it('switches the Space calendar between month, seven days, a single day and the list without a write', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const scroll = HTMLElement.prototype.scrollTo
  HTMLElement.prototype.scrollTo = vi.fn()
  const host = document.createElement('div')
  document.body.append(host)
  const root = createRoot(host)
  try {
    await act(async () =>
      root.render(
        <CalendarSuite
          brandName="Studio"
          slug="studio"
          spaceId="studio"
          todayKey="2026-12-29"
          openYm="2026-12"
          minYm="2026-12"
          maxYm="2026-12"
          zoneLabel="PST"
          data={{ items: [], tasks: [], plans: [], spaceNames: {} }}
          team={[]}
          dayNotes={[]}
          sky={[]}
          initialView="month"
          newEventHref="/events/new"
          httpsUrl="https://frequency.test/ics"
          webcalUrl="webcal://frequency.test/ics"
          frozenClock
        />,
      ),
    )
    expect(host.querySelector('.cal-month')).toBeTruthy()
    const tabs = [...host.querySelectorAll<HTMLButtonElement>('.cal-views button')]
    expect(tabs.map((b) => b.textContent)).toEqual(['Month', 'Week', 'Day', 'Agenda'])
    for (const [index, selector] of [
      [1, '[data-days="7"]'],
      [2, '[data-days="1"]'],
      [3, '.cal-agenda'],
      [0, '.cal-month'],
    ] as const) {
      await act(async () => tabs[index]!.click())
      expect(host.querySelector('.cal-view ' + selector)).toBeTruthy()
    }
  } finally {
    await act(async () => root.unmount())
    host.remove()
    if (scroll) HTMLElement.prototype.scrollTo = scroll
    else Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo')
    vi.unstubAllGlobals()
  }
})
