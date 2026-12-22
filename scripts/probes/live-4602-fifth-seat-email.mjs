// LIVE-4602: the one email a Fifth Seat reservation sends. Fails until lib/fifth-seat/notify.ts queues it
// through enqueueEmail on the transactional lane with a dedupe key built from the holder's id and nothing
// else, the words come from one pure builder that wears the shared shell and uses none of the six words,
// and the stock catalog lists the template. Reads source only: it runs no test and sends nothing.
import { existsSync, readFileSync } from 'node:fs'
import ts from 'typescript'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const fail = (m) => { console.error(m); process.exit(1) }

const SENDER = 'lib/fifth-seat/notify.ts'
const BUILDER = 'lib/fifth-seat/reservation-email.ts'
const ID = 'fifth-seat-reserved'

// The code as the compiler reads it, so a word in a comment is never mistaken for a word in the code.
const parse = (file) => ts.createSourceFile(file, read(file), ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
const nodesOf = (tree) => {
  const all = []
  const walk = (node) => { all.push(node); ts.forEachChild(node, walk) }
  walk(tree)
  return all
}
const importsOf = (tree) => tree.statements.filter(ts.isImportDeclaration).map((d) => ({
  from: d.moduleSpecifier.text,
  typeOnly: d.importClause?.isTypeOnly === true,
  names: d.importClause?.namedBindings && ts.isNamedImports(d.importClause.namedBindings) ? d.importClause.namedBindings.elements.map((e) => e.name.text) : [],
}))
const callsTo = (tree, name) => nodesOf(tree).filter((n) => ts.isCallExpression(n) && n.expression.getText(tree) === name)
const property = (object, name) => object.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText() === name)?.initializer

// 1. The sender: one queue call, on the transactional lane, keyed to the person.
if (!read(SENDER)) fail(`${SENDER} is missing`)
if (!read(SENDER).startsWith("import 'server-only'")) fail(`${SENDER} is not server-only`)
if (!read(SENDER).includes('export async function sendReservationEmail(input: ReservationEmailInput): Promise<{ queued: boolean }> {')) {
  fail(`${SENDER} changed the signature the reserve flow calls`)
}
const sender = parse(SENDER)
const senderImports = importsOf(sender)
if (!senderImports.some((i) => i.from === '@/lib/email' && i.names.includes('enqueueEmail'))) fail(`${SENDER} does not import enqueueEmail from @/lib/email`)
if (!senderImports.some((i) => i.from === './reservation-email' && i.names.includes('buildReservationEmail'))) fail(`${SENDER} does not send the words from the one builder`)
if (senderImports.some((i) => i.from === 'resend') || callsTo(sender, 'sendRawEmail').length) fail(`${SENDER} reaches the provider itself instead of the queue`)
if (nodesOf(sender).some((n) => ts.isVoidExpression(n) && n.expression.getText(sender) === 'input')) fail(`${SENDER} is still the stub: it ignores its input and queues nothing`)
const queued = callsTo(sender, 'enqueueEmail')
if (queued.length !== 1) fail(`${SENDER} must queue the confirmation through enqueueEmail exactly once (found ${queued.length} calls)`)
if (!callsTo(sender, 'buildReservationEmail').length) fail(`${SENDER} never builds the email it queues`)
const opts = queued[0].arguments[1]
if (!opts || !ts.isObjectLiteralExpression(opts)) fail(`${SENDER} passes enqueueEmail no lane and no dedupe key`)
const lane = property(opts, 'lane')
if (!lane || !ts.isStringLiteral(lane) || lane.text !== 'transactional') fail(`${SENDER} does not name the transactional lane`)
const key = property(opts, 'dedupeKey')
const builtFromThePersonOnly = key && ts.isTemplateExpression(key)
  && key.head.text === `${ID}:`
  && key.templateSpans.length === 1
  && key.templateSpans[0].expression.getText(sender) === 'input.profileId'
  && key.templateSpans[0].literal.text === ''
if (!builtFromThePersonOnly) fail(`${SENDER} must key the email as \`${ID}:\${input.profileId}\`: one per person, built from the profile id and nothing else`)
if (!/\bsendReservationEmail\(/.test(read('lib/fifth-seat/reserve-flow.ts'))) fail('the reserve flow no longer calls sendReservationEmail, so a reservation sends no email')

// 2. The words: one pure builder that wears the shared shell.
if (!read(BUILDER)) fail(`${BUILDER} is missing`)
if (!/^export function buildReservationEmail\(/m.test(read(BUILDER))) fail(`${BUILDER} does not export buildReservationEmail`)
const builder = parse(BUILDER)
if (!callsTo(builder, 'emailShell').length) fail(`${BUILDER} does not render through emailShell`)
if (!callsTo(builder, 'escapeHtml').length) fail(`${BUILDER} does not escape what it prints`)
for (const i of importsOf(builder)) {
  if (i.from === './notify' ? !i.typeOnly : /^(server-only$|next\/|@\/lib\/(supabase|queue)\b)/.test(i.from)) fail(`${BUILDER} is no longer pure: it imports ${i.from}`)
}
if (callsTo(builder, 'enqueueEmail').length || nodesOf(builder).some((n) => ts.isIdentifier(n) && n.text === 'Date')) fail(`${BUILDER} is no longer pure: it queues or reads the clock`)

// The six words appear in nothing the email renders. Every name and every piece of text in the builder is
// read (comments are not part of the tree, and neither is the keyword that hands a value back).
const SIX = /invest|dividend|equit|profit|shareholder|return/i
const carriesText = (n) => ts.isIdentifier(n) || ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n) || ts.isRegularExpressionLiteral(n)
const loaded = nodesOf(builder).filter((n) => carriesText(n) && SIX.test(n.getText(builder))).map((n) => n.getText(builder).slice(0, 60))
if (loaded.length) fail(`${BUILDER} carries one of the six words outside a comment: ${loaded.join(' | ')}`)

// 3. The stock catalog lists the template, and its test names it.
const catalog = read('lib/email-samples/catalog.ts')
if (!catalog.includes(`id: '${ID}'`) || !/\bbuildReservationEmail\(/.test(catalog)) fail(`lib/email-samples/catalog.ts has no ${ID} sample built by buildReservationEmail`)
if (!read('lib/email-samples/catalog.test.ts').includes(`'${ID}'`)) fail(`lib/email-samples/catalog.test.ts does not name ${ID}`)

// 4. The proofs are still written down (this probe reads them; it does not run them).
const proofs = {
  'lib/fifth-seat/notify.test.ts': ["vi.mock('@/lib/email'", 'reserving twice sends one email', 'two different keys', 'nothing for an empty address'],
  'lib/fifth-seat/reservation-email.test.ts': ['none of the six words', 'only when there is one', 'only while it does not work yet', 'escapes a name', 'no em dash'],
}
for (const [file, lines] of Object.entries(proofs)) {
  for (const proof of lines) if (!read(file).includes(proof)) fail(`${file} lost the proof: ${proof}`)
}
console.log('ok')
