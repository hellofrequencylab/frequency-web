// SCAN-1641 probe: no /pricing add-on or Network button ends on a bare sign-in page or the free builder for someone
// with no Space. Before: signed out, "Add a domain" / "Add a Space" went to /sign-in, then /spaces/new ("Always
// free"); "Start a Network" went straight to /spaces/new?plan=network (pricing paths audit 2026-12-16, Daniel "Fix
// everything you can").
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`SCAN-1641: ${m}`); process.exit(1) }
const links = readFileSync('lib/pricing/addon-links.ts', 'utf8')
if (!/custom_domain: \{[^}]*startPlan: 'business'/.test(links)) fail('Add a domain with no Space does not buy Business first')
if (!/collective_space: \{[^}]*startPlan: 'collective'/.test(links)) fail('Add a Space with no Space does not buy Collective first')
if (!/foundingYearOpen\(\) \? founderPayFirstHref\(t\.startPlan\)/.test(links)) fail('the add-on start does not open the pay-first checkout')
if (!/network: \{[^}]*inSpace: '\/settings\/billing\?plan=network', start: NETWORK_SETUP_HREF/.test(links)) fail('Start a Network has no owner checkout and setup-call route')
const grid = readFileSync('lib/pricing/pricing-grid.ts', 'utf8')
if (/label: 'Start a Network', href: operatorStartHref\('network'\)/.test(grid)) fail('the Network card still opens the free builder')
console.log('SCAN-1641: add-ons and Network lead to a checkout or the setup call, never a bare sign-in or the free builder')
