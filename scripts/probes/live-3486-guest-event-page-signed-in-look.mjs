// LIVE-3486 probe: the signed-out share page /events/<slug> wears the signed-in event page's look (owner decision card
// 2026-12-10, "Use the signed-in event page look"): the member page's own layout (EventDetailTemplate) inside the
// .fqm-evh scope, the wide cover (FqEventCover), the fact lines (FqEventFact), the Starts in clock (FqEventCountdown),
// RSVP and Share, Activity, the RSVP box at #rsvp and Event Details with Add to calendar. Fails on main: the page drew
// the dark blurred backdrop and the poster (fqm-pe-backdrop, FqPublicEventHero).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const body = read('components/frequency/members/event/public-event-body.tsx')
const chat = read('components/frequency/members/event/public-event-chat.tsx')

assert.ok(/<EventDetailTemplate/.test(body) && /className="fqm-evh"/.test(body), 'the share page does not use the member event layout')
assert.ok(/<FqEventCover/.test(body) && /<FqEventFact/.test(body) && /<FqEventCountdown/.test(body), 'no wide cover, fact lines or Starts in clock')
assert.ok(/<EventShareButton/.test(body) && /id="rsvp"/.test(body) && /Event Details/.test(body) && /<AddToCalendar/.test(body), 'no Share, RSVP box or Event Details')
assert.ok(/>Activity</.test(chat) && /Say hi before the event\./.test(chat), 'no Activity composer')
assert.ok(!/fqm-pe-backdrop/.test(body) && !/FqPublicEventHero/.test(body), 'the dark backdrop and poster are still drawn')
console.log('LIVE-3486 ok')
