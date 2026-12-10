// LIVE-3484 probe: the signed-out event share page is drawn in the member event page's shape (the trail, the wide
// FqEventCover with the mode pill, kicker and title, the facts as FqEventFact lines, one RSVP action down to #rsvp,
// then a two-column body with the Join box first in the side column), and the Post Your Event preview renders the
// same layout component. Fails on main: the share page drew the dark poster-and-scrim hero (fqm-pe-poster).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const hero = read('components/frequency/members/event/public-event-hero.tsx')
const body = read('components/frequency/members/event/public-event-body.tsx')
const preview = read('components/frequency/site/pages/feature-builder/event-page-preview.tsx')
const css = read('app/themes/frequency/members-b.css')

assert.ok(/<FqEventCover/.test(hero) && /<FqEventFact icon="event" className="is-when"/.test(hero), 'the shared layout does not draw the member cover and fact lines')
assert.ok(/className="fqm-evh fqm-pev"/.test(hero) && /className="fqm-evh-act"/.test(hero), 'the shared layout is not inside the member header scope')
assert.ok(!/fqm-pe-poster|fqm-pe-backdrop/.test(hero + body + preview + css), 'the old poster and scrim hero is still drawn')
assert.ok(/id="rsvp"/.test(body) && /rsvpHref=\{canJoin \? '#rsvp' : null\}/.test(body), 'the share page header has no RSVP action down to the Join box')
assert.ok(/<FqPublicEventHero/.test(body) && /<FqPublicEventHero/.test(preview), 'the share page and the builder preview do not share one layout')
assert.ok(/\.fqm-pev-side>\.fqm-pev-join\{order:-1\}/.test(css), 'on a phone the Join box does not come right after the facts')
console.log('LIVE-3484 ok')
