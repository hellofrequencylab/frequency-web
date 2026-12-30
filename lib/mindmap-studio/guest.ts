import { parseNotes, readMap, type Mindmap } from './model.ts'
import type { Answers } from './guide.ts'

export const workshop = `Community workshop
  Venue
    Find a room
    Confirm capacity
  Invitations
    Invite a cohost`

export function outlineMap(text: string) {
  const [name, ...lines] = text.trim().split(/\r?\n/)
  if (!name) throw Error('Start with a title on the first line.')
  return readMap(parseNotes(name.trim(), lines.join('\n'), false))
}

export function outlineRows(doc: Mindmap) {
  const rows: { id: string; label: string; depth: number; parent: string | null }[] = []
  function walk(parent: string | null, depth: number) {
    for (const { id, label } of doc.ideas.filter((n) => n.parent === parent)) {
      rows.push({ id, label, depth, parent })
      walk(id, depth + 1)
    }
  }
  walk(null, 0)
  return rows
}

// A printable hierarchy with a row per idea. Notes, URLs and metadata never enter the image.
export function mapImage(input: Mindmap) {
  const rows = outlineRows(readMap(input))
  const max = Math.max(...rows.map((x) => x.depth))
  const width = 1000 + max * 56
  const y = new Map<string, number>()
  const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  const shapes: string[] = []
  let top = 28
  for (const { id, label, depth, parent } of rows) {
    const lines = Array.from(label.replace(/\s+/g, ' '))
      .join('')
      .match(/.{1,42}(?:\s|$)|.{1,42}/gu) ?? [label]
    const height = lines.length * 30 + 24,
      mid = top + height / 2,
      x = 28 + depth * 56
    y.set(id, mid)
    if (parent)
      shapes.push(
        '<path d="M' +
          (x - 30) +
          ' ' +
          y.get(parent) +
          ' V' +
          mid +
          ' H' +
          x +
          '" stroke="teal" stroke-width="3" fill="none"/>',
      )
    shapes.push(
      '<rect x="' +
        x +
        '" y="' +
        top +
        '" width="926" height="' +
        height +
        '" rx="14" fill="' +
        (depth ? 'aliceblue' : 'midnightblue') +
        '"/>',
    )
    lines.forEach((line, i) =>
      shapes.push(
        '<text x="' +
          (x + 18) +
          '" y="' +
          (top + 34 + i * 30) +
          '" font-family="sans-serif" font-size="21" fill="' +
          (depth ? 'midnightblue' : 'white') +
          '">' +
          escape(line) +
          '</text>',
      ),
    )
    top += height + 14
  }
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" width="' +
    width +
    '" height="' +
    (top + 14) +
    '" viewBox="0 0 ' +
    width +
    ' ' +
    (top + 14) +
    '"><rect width="100%" height="100%" fill="white"/>' +
    shapes.filter((x) => x.startsWith('<path')).join('') +
    shapes.filter((x) => !x.startsWith('<path')).join('') +
    '</svg>'
  )
}

/** The finished example on /tools/mindmap: a guided map with every question answered, so a visitor sees what
 *  the questions make before answering any. Built through buildMap like any guest's map. */
export const showcase: Answers = {
  kind: 'business',
  name: 'Moonlight Supper Club',
  about: 'A monthly long-table dinner where neighbors cook together and leave as friends.',
  sides: ['Guests', 'Our hosts'],
  parts: [
    { name: 'Get found', icon: 'compass', story: 'A neighbor hears about the next supper.',
      left: 'Hear about it', leftSteps: ['See the flyer at the market', 'Get a friend’s invite'],
      right: 'Share the date', rightSteps: ['Post the menu', 'Hand out flyers'] },
    { name: 'Save a seat', icon: 'ticket', story: 'They pick a night and save a seat.',
      left: 'Choose a night', leftSteps: ['Pick a date', 'Pay for a seat'],
      right: 'Open the table', rightSteps: ['Set the seat count', 'Send the address'] },
    { name: 'The supper', icon: 'sparkles', story: 'Everyone cooks, eats and talks.',
      left: 'Cook and share', leftSteps: ['Bring one dish', 'Meet the table'],
      right: 'Hold the night', rightSteps: ['Welcome each guest', 'Start the first course'] },
    { name: 'Stay close', icon: 'messages-square', story: 'They come back next month with a friend.',
      left: 'Keep in touch', leftSteps: ['Join the group chat', 'Bring a friend'],
      right: 'Follow up', rightSteps: ['Send the photos', 'Announce the next date'] },
  ],
}
