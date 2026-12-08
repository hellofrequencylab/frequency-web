// LIVE-3171: the Conscious Copper Armory public website kit draws every design component, serves its pages from SitePage
// for the consciouscopperarmory Space, reads only real shop, event and contact data, and never asks for a card.
import { readFileSync, existsSync } from 'node:fs'

const read = (path) => (existsSync(path) ? readFileSync(path, 'utf8') : '')
const fail = []
const kit = read('components/sites/copper-armory-kit.tsx')
const site = read('components/sites/copper-armory-site.tsx')
const pub = read('components/sites/copper-armory-public.tsx')
const pages = read('components/sites/copper-armory-pages.ts')
const page = read('components/sites/site-page.tsx')

const COMPONENTS = ['TextLink', 'Button', 'StockBadge', 'NoticeBar', 'Accordion', 'EmptyState', 'Field', 'Select', 'Checkbox', 'NewsletterSignup', 'Hero', 'Section', 'Closer', 'SiteHeader', 'SiteFooter', 'ProductGallery', 'ProductCard', 'CartLineItem', 'CartDrawer', 'ReviewCard', 'FeatureCard', 'EventRow', 'BookingPicker', 'Statement', 'StorySplit', 'StatRow', 'StepList', 'OfferCard', 'PlanCard', 'PersonCard', 'ChapterCard', 'PhotoGrid', 'LibraryCard', 'RecordingPlayer', 'LocationPanel', 'ContactForm', 'GiveForm', 'SpotlightDoor']
for (const c of COMPONENTS) if (!new RegExp(`export function ${c}\\(`).test(kit)) fail.push(`kit is missing ${c}`)
if (/rgba?\(|#[0-9a-fA-F]{3,8}\b/.test(kit.replace(/\/\/.*$/gm, ''))) fail.push('the kit carries a literal color; it must read --ca-* tokens')
if (/setDone\(true\);on(Submit|Give|Confirm)/.test(kit)) fail.push('a kit form shows success before its handler answers')
if (/^'use client'/.test(pages)) fail.push('copper-armory-pages.ts must stay a plain module (the server half reads its list)')
if (!/copperArmoryPageOf\(siteStyle\.theme, space\.slug, pageSlug\)/.test(page) || !/CopperArmoryPublicPage/.test(page)) fail.push('SitePage does not route the Copper Armory kit pages')
if (!/mayWearTheme\('copper-armory', slug\)/.test(pub)) fail.push('the kit is not gated to the Space that may wear it')
if (!/listPublicSpaceCatalog\(space\.id\)/.test(pub)) fail.push('the shop does not read the live catalog')
if (!/submitContactForm\(/.test(site)) fail.push('the forms do not post through the public contact door')
if (/twin-spiral-arm-cuff|Card number|Place Order|Sample review/.test(site + pub)) fail.push('the site draws a sample product, review or a card form')
for (const a of ['brand/logo-mark.webp', 'brand/finger-map.webp', 'textures/wood-dark.webp', 'textures/sparks.webp', 'icons/anvil.webp', 'icons/hammer.webp', 'icons/hammer.svg', 'products/hand-spiral-worn.webp']) if (!existsSync(`public/sites/copper-armory/${a}`)) fail.push(`missing asset ${a}`)

if (fail.length) { console.error('✗ LIVE-3171:\n  ' + fail.join('\n  ')); process.exit(1) }
console.log(`✓ LIVE-3171: ${COMPONENTS.length} kit components, routed by SitePage for consciouscopperarmory, live catalog and contact door, no card form`)
