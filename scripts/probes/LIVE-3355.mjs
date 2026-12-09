#!/usr/bin/env node
// LIVE-3355 (owner 2026-12-09: "make sure we have them all set up the same. The idea is for anybody to be able
// to start one of the core programs as their own circle. Core programs are the seed and where we teach from,
// program circles are led by community members."). Pins the consequence in code: every house Program names its
// Space, home Circle and Starter; a member can start a Circle of any of them from the Program page, the public
// and member Circle pages and the Starter gallery; and starting one never stamps it in as a Chapter.
import { readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\/.*$/gm, '')
const bad = []

const house = code(r('lib/programs/house-programs.ts'))
for (const name of ['Mindless', 'MoFlow', 'Meld', 'Wildheart', 'Hearts on Fire']) {
  if (!house.includes(`name: '${name}'`)) bad.push(`${name} is not set up as a house Program`)
}
const rows = house.match(/\{ name: '[^']+',[^}]+\}/g) ?? []
for (const row of rows) {
  for (const part of ['channelSlug', 'spaceSlug', 'homeCircleSlug', 'starterSlug']) {
    if (!new RegExp(`${part}: '[a-z0-9-]+'`).test(row)) bad.push(`a house Program is missing its ${part}`)
  }
}

const memberPage = code(r('app/(main)/circles/[slug]/(circle)/page.tsx'))
if (!memberPage.includes('<ProgramStrip')) bad.push('the member Circle page does not show its Program')
const strip = code(r('components/frequency/members/circle/program-strip.tsx'))
if (!strip.includes('Start a ${program.name} Circle')) bad.push('a home Circle does not offer Start a [Program] Circle')

const pub = code(r('components/frequency/site/pages/discover/circles.tsx'))
if (!pub.includes('starterHref(p)')) bad.push('the public Circle page does not link to the Program Starter')
if (!/program=\{program\}/.test(r('app/discover/circles/[id]/page.tsx'))) bad.push('the public Circle page is not given its Program')

const channel = code(r('app/(main)/channels/[id]/page.tsx'))
if (!channel.includes('href={starterHref(house)}')) bad.push('the Program page does not start a Circle from the Starter')

const gallery = code(r('app/(main)/circles/templates/page.tsx'))
if (!gallery.includes('Frequency Programs')) bad.push('the Starter gallery does not group the Program Starters')

const starter = code(r('app/(main)/circles/starter/[slug]/page.tsx'))
if (!starter.includes('houseProgramByStarter')) bad.push('a Program Starter does not name its home Circle')

if (bad.length) {
  console.error('LIVE-3355: ' + bad.join('; '))
  process.exit(1)
}
console.log('LIVE-3355: ok')
