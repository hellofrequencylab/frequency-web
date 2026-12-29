// SEC-083: feed post photos are not public. Fails while the composer still hands out a public
// Storage URL for the posts bucket, while the gated route or the private-bucket migration is
// missing, or while the path tests fail.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const fail = (m) => { console.error(`SEC-083: ${m}`); process.exit(1) }
const composer = readFileSync('components/feed/composer.tsx', 'utf8')
if (/from\('posts'\)\.getPublicUrl/.test(composer)) fail('the composer still builds a public URL for post photos')
if (!existsSync('app/api/post-photo/[...path]/route.ts')) fail('the gated post photo route is missing')
const mig = readdirSync('supabase/migrations').find((f) => f.endsWith('_private_post_photos.sql'))
if (!mig || !/set public = false where id = 'posts'/.test(readFileSync(`supabase/migrations/${mig}`, 'utf8'))) fail('no migration makes the posts bucket private')
try {
  execFileSync('pnpm', ['exec', 'vitest', 'run', 'lib/feed/post-photo-path.test.ts'], { stdio: 'inherit' })
} catch { fail('the post photo path tests fail') }
console.log('SEC-083: post photos sit in a private bucket behind a per-viewer route')
