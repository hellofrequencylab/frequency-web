import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { compile } from 'tailwindcss'
import { NODE_DEVICE_MAX_WIDTH, nodeDeviceVariants, hasDeviceOverrides } from '@/lib/builder/node-responsive'
import type { BlockNode } from '@/lib/entity-blocks/node-tree'
import { DEVICE_COPY_CLASS, deviceCopyKey } from './device-variants'

const node = (responsive?: BlockNode['responsive']): BlockNode => ({
  nid: 'n1',
  type: 'photoHero',
  content: { title: 'Hello', buttonOn: true },
  ...(responsive ? { responsive } : {}),
})

describe('nodeDeviceVariants (PROG-E5C)', () => {
  it('a node without overrides is one variant holding the node itself', () => {
    const n = node()
    const variants = nodeDeviceVariants(n)
    expect(variants).toHaveLength(1)
    expect(variants[0]!.node).toBe(n)
    expect(variants[0]!.devices).toEqual(['desktop', 'tablet', 'phone'])
  })

  it('overrides that change nothing are one variant holding the node itself', () => {
    const n = node({ phone: { title: 'Hello' } })
    const variants = nodeDeviceVariants(n)
    expect(variants).toHaveLength(1)
    expect(variants[0]!.node).toBe(n)
  })

  it('a phone override is two variants: tablet shares the desktop copy', () => {
    const variants = nodeDeviceVariants(node({ phone: { buttonOn: false } }))
    expect(variants.map((v) => v.devices)).toEqual([['desktop', 'tablet'], ['phone']])
    expect(variants[0]!.node).toEqual({ nid: 'n1', type: 'photoHero', content: { title: 'Hello', buttonOn: true } })
    expect(variants[1]!.node).toEqual({ nid: 'n1', type: 'photoHero', content: { title: 'Hello', buttonOn: false } })
    for (const v of variants) expect('responsive' in v.node).toBe(false)
  })

  it('a tablet override alone leaves desktop and phone on one copy (phone inherits desktop, not tablet)', () => {
    const variants = nodeDeviceVariants(node({ tablet: { title: 'Mid' } }))
    expect(variants.map((v) => v.devices)).toEqual([['desktop', 'phone'], ['tablet']])
  })

  it('the same tablet and phone override share one copy; different ones are three', () => {
    const same = nodeDeviceVariants(node({ tablet: { title: 'Small' }, phone: { title: 'Small' } }))
    expect(same.map((v) => v.devices)).toEqual([['desktop'], ['tablet', 'phone']])
    const different = nodeDeviceVariants(node({ tablet: { title: 'Mid' }, phone: { title: 'Hi' } }))
    expect(different.map((v) => v.devices)).toEqual([['desktop'], ['tablet'], ['phone']])
  })

  it('hasDeviceOverrides sees a bag anywhere in the rows and nothing on a plain document', () => {
    expect(hasDeviceOverrides([{ cells: [[node()], [node()]] }])).toBe(false)
    expect(hasDeviceOverrides([{ cells: [[node()], [node({ tablet: { title: 'Mid' } })]] }])).toBe(true)
  })
})

describe('the classes that pick the copy', () => {
  it('there is a class for every set of devices a variant can have', () => {
    const sets = [['desktop'], ['tablet'], ['phone'], ['desktop', 'tablet'], ['tablet', 'phone'], ['desktop', 'phone']] as const
    for (const set of sets) expect(DEVICE_COPY_CLASS[deviceCopyKey(set)], set.join(' ')).toBeTypeOf('string')
    expect(Object.keys(DEVICE_COPY_CLASS)).toHaveLength(sets.length)
    expect(deviceCopyKey(['phone', 'desktop'])).toBe('desktop phone')
  })

  it('the widths are the shared device widths and the classes only ever hide', () => {
    const { tablet, phone } = NODE_DEVICE_MAX_WIDTH
    const allowed = new Set([`max-[${tablet + 1}px]`, `max-[${phone + 1}px]`, `min-[${tablet + 1}px]`, `min-[${phone + 1}px]`])
    for (const cls of Object.values(DEVICE_COPY_CLASS)) {
      for (const token of cls.split(' ')) {
        const parts = token.split(':')
        expect(parts.pop()).toBe('hidden')
        for (const variant of parts) expect(allowed.has(variant), token).toBe(true)
      }
    }
  })

  it('exactly the copies for a device show at that width', () => {
    // Tailwind compiles `max-[N]` to `width < N` and `min-[N]` to `width >= N` (pinned in the next test).
    // Read each class as the widths it hides, then check phone, tablet and desktop widths.
    const hides = (token: string, width: number) =>
      token
        .split(':')
        .slice(0, -1)
        .every((v) => {
          const n = Number(/\[(\d+)px\]/.exec(v)![1])
          return v.startsWith('max-') ? width < n : width >= n
        })
    const widths = { phone: [320, 390, 600, 600.5], tablet: [601, 820, 1024, 1024.5], desktop: [1025, 1280, 1920] } as const
    for (const [key, cls] of Object.entries(DEVICE_COPY_CLASS)) {
      for (const [device, list] of Object.entries(widths)) {
        for (const width of list) {
          const hidden = cls.split(' ').some((token) => hides(token, width))
          expect(hidden, `${key} at ${width}`).toBe(!key.split(' ').includes(device))
        }
      }
    }
  })

  it('every class compiles to a rule in the real stylesheet compiler', async () => {
    const load = async (id: string, base: string) => {
      const path = id.startsWith('tailwindcss')
        ? join(process.cwd(), 'node_modules', id === 'tailwindcss' ? 'tailwindcss/index.css' : id)
        : join(base, id)
      return { path, base: dirname(path), content: readFileSync(path, 'utf8') }
    }
    const compiler = await compile('@import "tailwindcss";', { base: process.cwd(), loadStylesheet: load })
    const tokens = [...new Set(Object.values(DEVICE_COPY_CLASS).flatMap((c) => c.split(' ')))]
    const css = compiler.build(tokens)
    for (const token of tokens) {
      const selector = `.${token.replace(/[\\[\]:]/g, '\\$&')}`
      expect(css, token).toContain(selector)
    }
    expect(css).toMatch(/@media \(width < 601px\) \{\s*\.max-\\\[601px\\\]\\:hidden/)
    expect(css).toMatch(/@media \(width >= 601px\) \{\s*\.min-\\\[601px\\\]\\:hidden/)
    expect(css).toMatch(/@media \(width < 1025px\) \{\s*\.max-\\\[1025px\\\]\\:hidden/)
    expect(css).toMatch(/@media \(width >= 1025px\) \{\s*\.min-\\\[1025px\\\]\\:hidden/)
  })
})
