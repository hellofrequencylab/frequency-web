// The one door repo tooling reads a file through (SEC-089). The backlog runner, the probe lanes and the
// dead-export gate all read paths they built themselves, but the path is still a variable, so a typo'd
// glob or a symlink in the tree could walk them out of the checkout. This resolves the real path and
// refuses anything outside the repository, so those reads can only ever see repo files.
import { readFileSync, realpathSync } from 'node:fs'
import { dirname, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = realpathSync(resolve(dirname(fileURLToPath(import.meta.url)), '..', '..'))

/** The real path of `file` when it sits inside this repository; throws (code EOUTSIDE) otherwise. */
export function repoPath(file) {
  const real = realpathSync(file instanceof URL ? fileURLToPath(file) : resolve(String(file)))
  if (real !== ROOT && !real.startsWith(ROOT + sep)) {
    const err = new Error(`refusing to read outside the repository: ${real}`)
    err.code = 'EOUTSIDE'
    throw err
  }
  return real
}

/** readFileSync for a text file inside the repository only. */
export function readRepoText(file, encoding = 'utf8') {
  return readFileSync(repoPath(file), encoding)
}
