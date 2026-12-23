// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { buildFieldModel } from '@/lib/studio/kernel/review-kernel'
import { LISTING_MANIFEST } from '@/lib/studio/entities/listing'
import { SparkReview, type SparkReviewProps } from './spark-review'

const model = buildFieldModel(LISTING_MANIFEST, { title: 'Two chairs', kind: 'free', images: ['a.jpg'] })
const optionsFor = (path: string) => LISTING_MANIFEST.fields.find((f) => f.path === path)?.options

let root: Root
let box: HTMLDivElement
function show(props: Partial<SparkReviewProps>) {
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
  act(() => root.render(<SparkReview model={model} onEdit={() => {}} {...props} />))
}
const press = (name: string) =>
  act(() => [...box.querySelectorAll('button')].find((b) => b.textContent === name)!.click())

afterEach(() => {
  act(() => root.unmount())
  box.remove()
})

describe('SparkReview on something the author wrote (LIVE-4699)', () => {
  it('does not warn about lines the author typed when nothing is being verified', () => {
    show({ signals: false })
    expect(box.textContent).toContain('Two chairs')
    expect(box.textContent).not.toMatch(/needs a look/i)
  })

  it('still warns where facts are checked', () => {
    show({})
    expect(box.textContent).toMatch(/needs a look/i)
  })

  it('shows and edits a choice by its name', async () => {
    const onEdit = vi.fn()
    show({ signals: false, optionsFor, onEdit })
    expect(box.textContent).toContain('Free')
    press('Edit Type')
    const select = box.querySelector('select')!
    expect([...select.options].map((o) => o.value)).toEqual(['offer', 'free', 'lend', 'request'])
    await act(async () => [...box.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Save')!.click())
    expect(onEdit).toHaveBeenCalledWith('kind', 'free')
  })

  it('sends photos to the step that can really change them', () => {
    const onOpenElsewhere = vi.fn()
    show({ signals: false, opensElsewhere: (p) => p === 'images', onOpenElsewhere })
    press('Edit Photos')
    expect(onOpenElsewhere).toHaveBeenCalledWith('images')
    expect(box.querySelector('input')).toBeNull()
  })
})
