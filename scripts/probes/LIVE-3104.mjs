#!/usr/bin/env node
// LIVE-3104: the launch Spotlight (/launch/step/spotlight, where every Free Spotlight button lands) asks one question
// per card with a phone preview that fills in as the person types, instead of one long form beside an empty frame.
// It still posts to the same publish action, so no account is made until Publish (owner 2026-11-13).
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => readFileSync(p, 'utf8')
const path = 'components/launch/spotlight-builder.tsx'
assert.ok(existsSync(path), 'the stepped Spotlight builder is missing')
const b = read(path)
const flow = read('components/launch/launch-flow.tsx')
assert.ok(/if \(!live && !choices\)[\s\S]{0,120}<SpotlightBuilder/.test(flow), 'the launch page does not open on the stepped builder before publish')
assert.ok(/action=\{publishSpotlightFormAction\}/.test(b), 'the builder does not post to the launch publish action')
for (const k of ['name', 'line', 'link']) assert.ok(new RegExp(`type="hidden" name="${k}"`).test(b), `the builder does not carry ${k} to the publish action`)
assert.ok(/<SpotlightPreview name=\{draft\.name\} line=\{draft\.line\} link=\{draft\.link\}/.test(b), 'the preview does not follow what is typed')
assert.ok((b.match(/Question \d of 3/g) ?? []).length === 3, 'the builder does not ask one question per card')
assert.ok(!/—/.test(b), 'the builder copy has an em dash')
console.log('LIVE-3104: the launch Spotlight asks one question per card, the phone fills in as they type, publish is unchanged')
