#!/usr/bin/env node
// LIVE-3280 (owner 2026-12-09, feed rethink "This week's plan"): the member Feed is a short weekly plan, not a stream.
// The streak box is a daily check-in (open on the first visit of the day, one small line once a practice is logged),
// the search box, shortcut tiles and sort tabs are gone, Near you shows three, empty sections do not render, posts
// are the last 30 days with no Show more, and the composer sits under the posts. Fails on 5b0349a1, where the Feed
// opened with search, four stat pills over an always-open streak box, four shortcut tiles and five sort tabs.
import { existsSync, readFileSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const base = 'components/frequency/members/feed/'
const body = read(base + 'feed-body.tsx')
const standing = read(base + 'standing.tsx')
const planner = read(base + 'planner.tsx')
const posts = read(base + 'posts.tsx')
const bad = []
if (/FqFindField|Search the Feed/.test(body)) bad.push('the Feed still opens with a search box')
if (/fa-quick|quickLinks\(/.test(body)) bad.push('the Feed still draws the four shortcut tiles')
if (/aria-label="Sort the feed"|const SORTS/.test(body)) bad.push('the Feed still draws the sort tabs')
const iStanding = body.indexOf('<Standing'), iFirst = body.indexOf('place="first"'), iStream = body.indexOf('<FeedStream'), iComposer = body.indexOf('<FeedComposer')
if (iStanding < 0 || iFirst < 0 || iStanding > iFirst) bad.push('the daily check-in is not right under the greeting')
if (iComposer < 0 || iStream < 0 || iComposer < iStream) bad.push('the composer is not under the posts')
if (!/if \(items\.length === 0\) return null/.test(body)) bad.push('an empty Needs you still renders')
if (!/fq-checkin-v1/.test(standing) || !/const defaultOpen = !props\.loggedToday/.test(standing)) bad.push('the streak box is not a daily check-in that folds once a practice is logged')
if (!/\{boxOpen && <div className="fa-stats-composition">/.test(standing)) bad.push('the stat pills still show while the check-in is folded')
if (/fa-intents|const RADII/.test(planner)) bad.push('Near you still draws the intent and radius controls')
if (!/near\.slice\(0, NEAR_SHOWN\)/.test(planner) || !/const NEAR_SHOWN = 3/.test(planner)) bad.push('Near you is not capped at three')
if (!/\{plans\.length > 0 && \(/.test(planner)) bad.push('an empty Your people’s plans still renders')
if (!/const FRESH_DAYS = 30/.test(posts) || /<details/.test(posts)) bad.push('the posts are not the last 30 days, or a Show more is back')
if (!/journey\?\.nextLesson && <JourneyRunItem/.test(posts)) bad.push('a Journey with no open lesson still gets a card')
if (bad.length) { console.error(`LIVE-3280 FAIL:\n - ${bad.join('\n - ')}`); process.exit(1) }
console.log('LIVE-3280 ok: the Feed is a short weekly plan with a daily check-in, no empty boxes and a hard end.')
