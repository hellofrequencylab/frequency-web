import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { mapDocument, renderMapDocument } from './map-document'

describe('Shear Karma private overview', () => {
  it('keeps the planner on the hosted admin route behind its existing pass', async () => {
    const route = await readFile(join(process.cwd(), 'app/hosted/[host]/admin/[view]/page.tsx'), 'utf8')
    expect(route).toContain("view === 'overview' && host === 'shearkarma.frequencylocal.com'")
    expect(route).toContain('isShearCollectiveSite(space.slug, publishedWebsiteSnapshot(space.preferences))')
    const gate = route.indexOf('if (!(await siteAdminAllowed(token, host, space))) redirect(')
    expect(gate).toBeGreaterThan(0)
    expect(route.indexOf("import('@/components/sites/admin/shear-map/systems-map')")).toBeGreaterThan(gate)
    expect(route).toContain("dynamic = 'force-dynamic'")
    expect(route).toContain('index: false')
    const frame = await readFile(join(process.cwd(), 'components/sites/admin/shear-map/map-frame.tsx'), 'utf8')
    expect(frame).toContain('sandbox="allow-scripts allow-downloads allow-popups allow-popups-to-escape-sandbox"')
    expect(frame).not.toContain('allow-same-origin')
  })

  it('rejects missing or unreviewed data', async () => {
    expect(await mapDocument('', '')).toBeNull()
    expect(await mapDocument('```json collective-map-v1\n{}\n```', '')).toBeNull()
  })

  it('assembles the search and booking example without exposing private records in the codebase', async () => {
    const fixture = { rows: ['</script><script>unsafe'], mods: [] }
    const doc = await renderMapDocument(JSON.stringify(fixture), ':root{--fixture:1}')
    expect(doc).toContain(':root{--fixture:1}')
    expect(doc).not.toContain('@@')
    expect(doc).toContain('function priceExplanation')
    expect(doc).toContain('Search map')
    expect(doc).toContain('function inventory()')
    expect(doc).not.toMatch(/glossgenius|salon/i)
    const data = JSON.parse(doc.split('id="collective-data">')[1]!.split('</script>')[0]!)
    expect(data).toEqual(fixture)
    expect(doc).not.toContain('</script><script>unsafe')
  })
})
