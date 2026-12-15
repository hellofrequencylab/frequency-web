// JRN-050 (Journey rebuild lane C, design parts AboutDesktop / AboutPhone / PriceCard). Behind JOURNEY_V3 the
// Journey's About page is the rebuilt one: the story on the left, ONE price card (the page's own till) on the
// right, the refund plan in the card and the questions, reviews that say "None yet" plainly, a buy bar on a
// narrow screen, and no progress or done marks. Fails when the switch, the single till or any of those go.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-050: ${m}`); process.exit(1) }

const page = read('app/(main)/journeys/[slug]/page.tsx')
if (!/if \(journeyV3Enabled\(asWebRole\(viewer\?\.web_role\)\)\) \{[\s\S]*<AboutBody/.test(page)) fail('the About page has no rebuilt view behind JOURNEY_V3.')
if (!/const till = \{ offer, buyControl, tierGate, keepInTouch \}/.test(page) || !/\{\.\.\.till\}/.test(page)) fail('the rebuilt About page does not carry the till.')
if (!/q: 'Can I get my money back\?', a: refundLine/.test(page)) fail('the questions do not answer refunds with the refund plan.')
if (!/<JourneyDock/.test(page)) fail('the switch-off view lost its dock.')

const body = read('components/journey/v3/about-body.tsx')
if ((body.match(/\{card\}/g) ?? []).length !== 1) fail('the price card renders more than once (two tills).')
if (!/<ProductReviews \{\.\.\.reviewProps\} \/>/.test(body) || !/None yet\./.test(body)) fail('reviews do not say plainly when there are none.')
if (!/className="jy-buybar"/.test(body)) fail('a narrow screen has no buy bar.')
if (!/Go to Course/.test(body)) fail('an enrolled member is not shown the way to Course.')
if (/StepsDone|WhatsLeft|percent|jy-prog/.test(body)) fail('the About page shows progress.')
if (/[Ll]ocked|recorded|recording/.test(body)) fail('member copy talks in locks, or promises recordings the owner has not decided.')
console.log('JRN-050: ok')
