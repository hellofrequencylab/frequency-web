// JRN-035 (owner 2026-12-01): a Journey's owner picks how it can be remixed: open (everything),
// outline only, or closed. A paid Space Journey stays closed until they pick; Core Courses get no
// switch and the action refuses them. Fails when the switch, its column or its Core Course guard goes.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-035: ${m}`); process.exit(1) }

const mig = read('supabase/migrations/20270346950000_journey_remix_mode.sql')
if (!/add column if not exists remix_mode text/.test(mig) || !/remix_mode in \('off', 'outline', 'full'\)/.test(mig)) fail('journey_plans has no remix_mode column limited to off, outline and full.')

const actions = read('app/(main)/journeys/actions.ts')
const i = actions.indexOf('export async function setJourneyRemixMode(')
const body = actions.slice(i, actions.indexOf('\nexport ', i + 10))
if (i < 0) fail('there is no action to save the owner\'s remix choice.')
if (!/assertOwner\(planId\)/.test(body)) fail('setJourneyRemixMode does not check the caller owns the Journey.')
if (!/planIsHouseProgram\(/.test(body)) fail('setJourneyRemixMode does not refuse a Core Course.')

const rail = read('components/admin/modules/journey-settings-module.tsx')
if (!/!data\.remixLocked && <RailAutosaveForm action=\{saveRemix\}>/.test(rail)) fail('the Journey settings rail does not show the remix switch, or shows it on a Core Course.')

const plans = read('lib/journey-plans.ts')
if (!/readRemixSetting\(client, plan\.id\)/.test(plans)) fail('getPlanRemixMode ignores the owner\'s stored choice.')
