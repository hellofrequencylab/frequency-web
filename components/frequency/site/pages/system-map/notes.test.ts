import { JSDOM, VirtualConsole } from 'jsdom'
import { describe, expect, it } from 'vitest'
import { mapDocument } from './map-document'

type NodeRecord = {
  name: string
  parent: string
  children: string[]
  vision: boolean
  desc: string
}

async function openMap() {
  const errors: Error[] = []
  const dom = new JSDOM(await mapDocument(), {
    url: 'https://frequencylocal.com/build/system-map',
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    virtualConsole: new VirtualConsole().on('jsdomError', (e) => errors.push(e)),
    beforeParse(w) {
      Object.defineProperties(w.HTMLElement.prototype, {
        clientWidth: { get: () => 1280 },
        clientHeight: { get: () => 800 },
      })
      Object.defineProperty(w.document, 'fonts', { value: { ready: Promise.resolve() } })
      Object.defineProperty(w, 'structuredClone', { value: structuredClone })
      Object.defineProperty(w.HTMLCanvasElement.prototype, 'getContext', {
        value: () => ({ measureText: (s: string) => ({ width: s.length * 10 }) }),
      })
    },
  })
  const { document, localStorage, Event } = dom.window
  const click = (sel: string) => {
    const button = document.querySelector<HTMLButtonElement>(sel)
    expect(button, sel).toBeTruthy()
    button!.dispatchEvent(new dom.window.MouseEvent('click', { bubbles: true, cancelable: true }))
  }
  const fill = (sel: string, text: string) => {
    const field = document.querySelector<HTMLInputElement>(sel)!
    field.value = text
    field.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const nodes = (): Record<string, NodeRecord> => JSON.parse(localStorage.getItem('frequency-five.1.1')!).data.nodes
  const close = () => { dom.window.close(); expect(errors).toEqual([]) }
  return { document, localStorage, click, fill, nodes, close }
}

describe('Notes in the gated System Map', () => {
  it('previews headings and indents, protects markup, centers an editable group and undoes the whole import', async () => {
    const { document, localStorage, click, fill, nodes, close } = await openMap()
    try {
      click('[data-do="browse"]')
      click('[data-do="capture"]')
      fill('#notesTitle', 'Block party')
      fill('#notesParent', 'eventsR')
      fill('#notesText', '# Venue\r\n- Music\r\n\t1. Book DJ\n- Lights\n## Volunteers\n  • <img src=x>\n# Doors')
      expect(document.querySelector('#notesCount')?.textContent).toContain('7 ideas')
      expect(document.querySelector('#notesPreview img')).toBeNull()
      expect(localStorage.length).toBe(0)
      click('#notesApply')
      const graph = nodes()
      const group = graph.eventsR.children.at(-1)!
      expect(graph[group]).toMatchObject({ parent: 'eventsR', name: 'Block party', vision: true })
      const [venue, doors] = graph[group].children
      expect(graph[doors].name).toBe('Doors')
      const [music, lights, volunteers] = graph[venue].children
      expect(graph[music].name).toBe('Music')
      expect(graph[graph[music].children[0]].name).toBe('Book DJ')
      expect(graph[lights].name).toBe('Lights')
      expect(graph[graph[volunteers].children[0]].name).toBe('<img src=x>')
      expect(document.querySelector('#board img')).toBeNull()
      expect(document.querySelector<HTMLSelectElement>('#orbitScope')?.value).toBe(group)
      expect(document.querySelector('#board')?.textContent).toContain('Book DJ')
      click('[data-do="undo"]')
      expect(nodes()[group]).toBeUndefined()
      expect(nodes().eventsR.children).not.toContain(group)
      expect(document.querySelector('#orbitScope')).toBeNull()
      click('[data-do="redo"]')
      expect(nodes()[group]).toEqual(graph[group])
      expect(document.querySelector<HTMLSelectElement>('#orbitScope')?.value).toBe(group)
    } finally { close() }
  })

  it('requires a branch and a title, rejects oversized input intact, and keeps full sentences on a long note', async () => {
    const { document, localStorage, click, fill, nodes, close } = await openMap()
    try {
      click('[data-do="node:circles"]')
      click('[data-do="capture:circles"]')
      const enabled = () => !document.querySelector<HTMLButtonElement>('#notesApply')!.disabled
      const line = 'Ask friends from the neighborhood to meet on the patio after our walk together.'
      fill('#notesText', line)
      expect(enabled()).toBe(false)
      fill('#notesTitle', 'Community walk')
      expect(enabled()).toBe(false)
      fill('#notesParent', 'circlesL')
      expect(enabled()).toBe(true)
      for (const bad of [' ', 'x'.repeat(1701), 'note\n'.repeat(121), Array.from({ length: 11 }, (_, i) => ' '.repeat(i) + i).join('\n')]) {
        fill('#notesText', bad)
        expect(enabled()).toBe(false)
        expect(localStorage.length).toBe(0)
      }
      fill('#notesText', line + ' Meet at six?')
      click('#notesSplit')
      click('#notesApply')
      const graph = nodes()
      const center = graph.circlesL.children.at(-1)!
      const [long, short] = graph[center].children
      expect(graph[long].desc).toBe(line)
      expect(graph[long].name.length).toBeLessThanOrEqual(60)
      expect(graph[short].name).toBe('Meet at six?')
    } finally { close() }
  })
})
