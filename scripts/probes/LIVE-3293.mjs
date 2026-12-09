#!/usr/bin/env node
// LIVE-3293 (owner 2026-12-09: "adequate descriptions and inspiring CTAs for creation. Make sure the
// Circle Index is fully relevant"). Pins the consequence on both Circles indexes: a Circle card says
// what the Circle is, Starter Circles are photo ideas with a start line (never an empty box or a bare
// name), and the public page opens on the invitation to start one when no neighbor has yet.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/.*$/gm, '')
const bad = []
const body = code(r('components/frequency/members/circles/circles-body.tsx'))
const tile = body.slice(body.indexOf('function CircleTile'), body.indexOf('function WhatIsACircle'))
if (!/\{c\.about && /.test(tile)) bad.push('a member Circle card does not say what the Circle is')
const ideas = body.slice(body.indexOf('function StarterIdeas'), body.indexOf('async function CirclesHubLinks'))
if (!ideas.includes('backgroundImage') || !ideas.includes('Start this Circle') || !ideas.includes('c.about')) bad.push('a member Starter idea is not a photo, a line and a start call')
if (/member_count|circleStandingLine/.test(ideas)) bad.push('a Starter idea reads like a group')
const pub = code(r('components/frequency/site/pages/discover/circles.tsx'))
if (!pub.includes('Be the first on your street.') || !/ideaGrid\(starters\)/.test(pub)) bad.push('the public index does not open on Starter ideas when no neighbor Circle exists')
if (pub.includes('No neighbor Circles listed yet')) bad.push('the public index still leads with an empty box')
if (!/Next: \$\{next\.get\(c\.id\)\}/.test(pub)) bad.push('a public Circle card cannot show its next meetup')
if (!/starters=\{starters\} next=\{next\}/.test(r('app/discover/circles/page.tsx'))) bad.push('the public page does not pass the ideas and next meetups')
if (bad.length) {
  console.error('LIVE-3293: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3293: ok')
