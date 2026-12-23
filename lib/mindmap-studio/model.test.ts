import { describe, expect, it } from 'vitest'
import { fromPortableFile, branch, editIdea, layout, parseNotes, prune, readMap, relink, reorder } from './model'

describe('Mindmap Studio', () => {
  it('organizes pasted headings, nested bullets, paragraphs and linked steps', () => {
    const draft = parseNotes('Local dinner', '# Venue\r\n* Book the space\n\t1. Deposit\n# Guests\nInvite everyone. Who can help?\nBook the space → Invite everyone')
    expect(draft.ideas.map(n => [n.label, n.parent])).toEqual([
      ['Local dinner', null], ['Venue', 'root'], ['Book the space', 'n1'], ['Deposit', 'n2'],
      ['Guests', 'root'], ['Invite everyone.', 'n4'], ['Who can help?', 'n4'],
    ])
    expect(draft.links).toEqual([{ from: 'n2', to: 'n5', label: '' }])
    expect(readMap(JSON.parse(JSON.stringify(draft)))).toEqual(draft)
    expect(parseNotes('Name', 'A → B → C').links).toHaveLength(2)
    expect(() => parseNotes('Name', 'A → B\nA\nA')).toThrow(/ambiguous/)
  })
  it('reads the legacy seed as inert data and preserves directed links in both directions', () => {
    const outline = '# Team\n= Private\n- [a] Hub | A note | Area\n  - ? [b] Who helps?\n[a] -> [b] | Invites\n~ [b] -> [a] | Returns'
    const file = '<script id="studio-seed" type="application/json">' + JSON.stringify({ text: outline }) + '</script><script>throw Error()</script>'
    const doc = fromPortableFile(file)
    expect(doc.ideas[2]).toMatchObject({ parent: 'a', label: '? Who helps?' })
    expect(doc.links.map(l => l.label)).toEqual(['Invites', '~ Returns'])
    expect(() => fromPortableFile('<script>nothing</script>')).toThrow()
  })
  it('leaves long labels intact as notes, rejects unsafe links, orphan nodes and parent loops', () => {
    const doc = parseNotes('Ideas', 'a'.repeat(220) + '\n  Notes')
    expect(doc.ideas[1].note).toHaveLength(220)
    expect(() => readMap(editIdea(doc, 'n1', { url: 'javascript:alert(1)' }))).toThrow()
    expect(() => readMap(editIdea(doc, 'n1', { parent: 'n2' }))).toThrow()
    expect(() => readMap(editIdea(doc, 'n1', { parent: 'else' }))).toThrow()
    expect(() => readMap({ ...doc, links: [{ from: 'n2', to: 'bogus', label: '' }] })).toThrow()
    expect(() => parseNotes('A', 'next\n'.repeat(240))).toThrow()
  })
  it('organizes notes without overlaps and moves descendants with their branch', () => {
    const raw = Array.from({ length: 6 }, (_, i) => 'Area ' + i + '\n  One\n  Two\n  Three\n    Subgroup').join('\n')
    const doc = parseNotes('Center', raw)
    const set = branch(doc, 'n1')
    const before = layout(doc)
    const after = layout(editIdea(doc, 'n1', { dx: 96, dy: 72 }))
    for (const [i, n] of before.entries()) {
      for (const m of before.slice(i + 1)) expect(Math.hypot(m.x - n.x, m.y - n.y)).toBeGreaterThan(190)
      expect(after[i].x - n.x).toBe(set.has(n.id) ? 96 : 0)
      expect(after[i].y - n.y).toBe(set.has(n.id) ? 72 : 0)
    }
    expect(layout(editIdea(doc, 'n1', { folded: true }))).toHaveLength(before.length - (set.size - 1))
  })
  it('removes linked descendants without leaving dangling relationships', () => {
    const doc = parseNotes('Plan', 'Speakers\n  Speakers list\n  Guests\nHosts\nGuests -> Hosts')
    const pruned = prune(doc, 'n1')
    expect(pruned.ideas.map(n => n.label)).toEqual(['Plan', 'Hosts'])
    expect(pruned.links).toEqual([])
    expect(() => prune(doc, 'root')).toThrow()
  })
  it('reorders a branch around its ring, carrying descendants and leaving other branches alone', () => {
    const doc = parseNotes('Center', 'A\n  A1\n  A2\nB\n  B1\nC')
    const angle = (map: typeof doc, id: string) => {
      const n = layout(map).find(v => v.id === id)!
      return Math.atan2(n.y, n.x)
    }
    const order = (map: typeof doc) => map.ideas.filter(n => n.parent === 'root').map(n => n.label)
    const later = readMap(reorder(doc, 'n1', 1))
    expect(order(later)).toEqual(['B', 'A', 'C'])
    expect(angle(later, 'n1')).toBeGreaterThan(angle(later, 'n4'))
    expect(angle(doc, 'n1')).toBeLessThan(angle(doc, 'n4'))
    expect(later.ideas.filter(n => n.parent === 'n1').map(n => n.label)).toEqual(['A1', 'A2'])
    expect(angle(later, 'n6')).toBe(angle(doc, 'n6'))
    expect(readMap(reorder(later, 'n3', -1)).ideas.filter(n => n.parent === 'n1').map(n => n.label)).toEqual(['A2', 'A1'])
    expect(reorder(reorder(doc, 'n1', 1), 'n1', -1)).toEqual(doc)
    for (const [id, step] of [['n1', -1], ['n6', 1], ['root', 1], ['missing', 1]] as const) expect(reorder(doc, id, step)).toBe(doc)
  })
  it('relabels and reverses a connection, and refuses a reversal that duplicates another', () => {
    const doc = parseNotes('Plan', 'Speakers\nHosts\nGuests\nSpeakers -> Hosts\nHosts -> Guests')
    const edited = readMap(relink(relink(doc, 0, { label: ' invites ' }), 1, { reverse: true }))
    expect(edited.links).toEqual([{ from: 'n1', to: 'n2', label: 'invites' }, { from: 'n3', to: 'n2', label: '' }])
    expect(relink(doc, 5, { reverse: true })).toEqual(doc)
    const both = { ...doc, links: [...doc.links, { from: 'n2', to: 'n1', label: 'answers' }] }
    expect(readMap(both).links).toHaveLength(3)
    expect(() => readMap(relink(both, 0, { reverse: true }))).toThrow(/only appear once/)
    expect(() => readMap(relink(doc, 0, { label: 'x'.repeat(81) }))).toThrow()
  })
  it('round-trips an exported map through JSON after notes, moves, folds, reorders and connection edits', () => {
    let doc = parseNotes('Local dinner', '# Venue\n- Book the space\n# Guests\nInvite everyone. Who can help?\nBook the space -> Invite everyone')
    doc = editIdea(doc, 'n1', { dx: 96, dy: -40, folded: true, note: 'Line one\nLine "two" · ✓', url: 'https://example.test/venue?a=1&b=2' })
    doc = readMap(relink(reorder(doc, 'n3', -1), 0, { label: 'then', reverse: true }))
    const exported = JSON.stringify(doc)
    const imported = readMap(JSON.parse(exported))
    expect(imported).toEqual(doc)
    expect(JSON.stringify(imported)).toBe(exported)
    expect(layout(imported)).toEqual(layout(doc))
    expect(() => readMap(JSON.parse(exported.replace('"version":1', '"version":2')))).toThrow()
    expect(() => readMap({ ...imported, owner: 'someone' })).not.toThrow()
    expect(readMap({ ...imported, owner: 'someone' })).toEqual(doc)
  })
})
