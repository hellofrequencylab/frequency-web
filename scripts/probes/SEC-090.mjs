// SEC-090: a feed photo with a long file name still serves. The composer builds its upload path
// with the same bounded builder the photo route accepts (Aikido review on #6997).
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'

const fail = (m) => { console.error(`SEC-090: ${m}`); process.exit(1) }
const composer = readFileSync(new URL('../../components/feed/composer.tsx', import.meta.url), 'utf8')
if (!/postPhotoObjectPath\(user\.id, imageFile\.name\)/.test(composer)) fail('composer does not build its upload path with postPhotoObjectPath')
try {
  execFileSync('npx', ['vitest', 'run', 'lib/feed/post-photo-path.test.ts', '-t', 'SEC-090'], { stdio: 'pipe' })
} catch (e) {
  fail(`long-name tests failed\n${String(e.stdout ?? '')}${String(e.stderr ?? '')}`)
}
console.log('SEC-090: long photo names are cut to a path the route serves')
