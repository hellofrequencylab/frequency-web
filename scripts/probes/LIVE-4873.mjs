// LIVE-4873: the Theme Element Library's Infographic blocks (ADR-1739 L0 + L3). Fails when the ten kinds are not
// registered on website pages, when a figure is not server-drawn in the package's DOM with its data table, when an
// empty number does not hold Publish, or when the sheet carries a literal colour instead of token roles.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const env = read('lib/infographics/envelope.ts')
const kinds = ['stats', 'steps', 'timeline', 'comparison', 'meter', 'bar', 'donut', 'iconList', 'pictogram', 'quote']
if (!kinds.every((k) => env.includes(`'${k}'`))) bad.push('envelope is missing a kind')
if (!/z\.number\(\)\.finite\(\)\.nullable\(\)/.test(env)) bad.push('numbers are not nullable')
const block = read('components/page-editor/blocks/infographic.tsx')
if (/^['"]use client['"]/m.test(block)) bad.push('the block ships client JS')
for (const s of ['className="ig-fig"', 'aria-hidden="true"', 'See the data', 'needs a source', 'Publish blocked: fill every number', 'className="ig-sr"']) if (!block.includes(s)) bad.push(`figure lacks ${s}`)
const config = read('lib/page-editor/config.tsx')
if (!/\.\.\.infographicComponents/.test(config) || !/infographics:\s*\{/.test(config)) bad.push('blocks not registered')
if (!/'roles', 'infographics'\]/.test(read('lib/page-editor/palette-scope.ts'))) bad.push('not offered on website pages')
if (!/isInfographicType\(block\.type\)\) return blockMissingNumbers\(block\)/.test(read('lib/sites/editor/publish-checks.ts'))) bad.push('empty numbers do not hold Publish')
const css = read('components/sites/infographics-css.ts')
if (!css || /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(css)) bad.push('sheet missing or carries a literal colour')
if (!/docHasInfographics\(doc\) && <style>\{infographicsCss\(theme\)\}<\/style>/.test(read('components/sites/website-document.tsx'))) bad.push('sheet not emitted on website pages')
if (bad.length) {
  console.error('LIVE-4873: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4873: ten infographic kinds draw on the server from one envelope, empty numbers hold Publish, the sheet reads token roles')
