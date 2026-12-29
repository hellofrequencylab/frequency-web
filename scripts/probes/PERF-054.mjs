import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path, 'utf8')
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
const config = (await import(pathToFileURL(resolve('vitest.config.ts')).href)).default
assert.equal(resolve(config.test.fsModuleCachePath ?? 'node_modules/.vitest-cache'), resolve('.vitest-cache'))
assert.ok(read('.gitignore').split('\n').includes('/.vitest-cache/'))
