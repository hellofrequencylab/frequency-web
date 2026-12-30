'use client'

// ─────────────────────────────────────────────────────────────────────────────
// THE CIRCLE SPARK (/circles/new), composed from the Studio Spark kit (docs/STUDIO.md §0).
//
// The first screen is ONE choice, not a menu of tools (owner 2026-12-09: "super generic ... too
// complex and poorly styled"):
//   1. Pick an idea      → the Starter Circles as photo tiles, each opening its Starter page
//   2. Bring your own    → "Describe it" (the brief → review → create) or "Blank Circle"
// It is not a step, so it shows no progress bar; the brief and the review are steps 1 and 2.
// The upload-or-paste box only ever fed the brief, so it lives there, folded shut.
//
// The screens are still `SparkShell`, and every field on the review step is a row from the CIRCLE
// manifest rendered by `FieldControl`. The server actions are untouched: committing runs
// createDraftFromSparkAction and pushes into the builder, and nothing persists until that commit.
// With Vera off, "Blank Circle" still makes a Circle by hand.
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { ArrowRight, PenLine, Sparkles } from 'lucide-react'
import { TemplateCover } from '@/components/circles/template-art'
import { Input } from '@/components/ui/field'
import { StudioField } from '@/components/studio/kit/studio-field'
import {
  FieldControl,
  SparkDropzone,
  SparkOffers,
  SparkShell,
  draftText,
  useQualityCheck,
} from '@/components/studio/spark'
import { CONNECTION_LOST, isConnectionLost } from '@/components/studio/spark/lost-connection'
import { CIRCLE_MANIFEST } from '@/lib/studio/entities/circle'
import { sparkFields } from '@/lib/studio/kernel/review-kernel'
import type { FieldDef } from '@/lib/studio/kernel/manifest'
import type { PillarSlug } from '@/lib/pillars'
import type { CircleSparkDraft } from '@/lib/ai/circle-spark'
import {
  sparkPreviewAction,
  createDraftFromSparkAction,
  createBlankDraftAction,
} from '@/app/(main)/circles/builder-actions'

// ── What the manifest says a Circle's Spark asks for ──────────────────────────────────────
// name · about · primaryPillar. Declared once (lib/studio/entities/circle.ts), filtered by the
// kernel, rendered by the kit. Adding a fourth is a manifest edit, not an edit here.
const SPARK_FIELDS = sparkFields(CIRCLE_MANIFEST)

const FIELD_BY_PATH = new Map(CIRCLE_MANIFEST.fields.map((f) => [f.path, f]))

/** The lean, asked BEFORE the draft (it steers what Vera writes) and confirmable after. */
const PILLAR_FIELD = FIELD_BY_PATH.get('primaryPillar')

/** Only a value the manifest itself declares counts as a Pillar. Keeps the Pillar list in one
 *  place (the manifest) rather than re-importing lib/pillars.ts into a client bundle. */
function asPillar(value: string): PillarSlug | null {
  const known = PILLAR_FIELD?.options?.some((o) => o.value === value)
  return known ? (value as PillarSlug) : null
}

/** The choice, then the own-idea path: the brief, the review. */
type Mode = 'choose' | 'questions' | 'review'
const TOTAL_STEPS = 2

/** How many Starter ideas the first screen shows before "See all". Two rows of three. */
const STARTER_TILES = 6

/** What the first screen needs of a Starter Circle: enough for a photo tile, nothing more. */
interface WizardStarter {
  slug: string
  name: string
  card: string
  imageUrl: string | null
  primaryPillar: PillarSlug
}

const OWN_DOOR =
  'flex w-full items-start gap-3 rounded-card border border-border bg-surface px-4 py-3 text-left transition-colors hover:border-primary/50 hover:bg-surface-elevated disabled:opacity-60'

/** A control's value comes back as a string or a list; every field here is scalar. */
const scalar = (v: string | string[]): string => (Array.isArray(v) ? v[0] ?? '' : v)

// ── The manifest ⇄ spark-draft seam ───────────────────────────────────────────────────────
//
// The manifest's paths mirror `CircleDraft` (what the builder autosaves), but this screen holds
// a `CircleSparkDraft` (what Vera returns and what createDraftFromSparkAction takes), and the two
// shapes name one field differently: the Circle's About is the spark's `oneLiner`. Two small pure
// functions bridge them so the field list can still come straight from the manifest.

function readSpark(spark: CircleSparkDraft, path: string): string {
  switch (path) {
    case 'name':
      return spark.name
    case 'about':
      return spark.oneLiner
    case 'primaryPillar':
      return spark.primaryPillar ?? ''
    default:
      return ''
  }
}

function writeSpark(spark: CircleSparkDraft, path: string, next: string): CircleSparkDraft {
  switch (path) {
    case 'name':
      return { ...spark, name: next }
    case 'about':
      return { ...spark, oneLiner: next }
    case 'primaryPillar':
      return { ...spark, primaryPillar: asPillar(next) }
    default:
      return spark
  }
}

/** One declared field, labeled. `toggle` prints its own label inside a `<label>`, so it is never
 *  wrapped in a second one. */
function Row({ def, value, onChange }: { def: FieldDef; value: string; onChange: (next: string) => void }) {
  const control = <FieldControl def={def} value={value} onChange={(v) => onChange(scalar(v))} />
  if (def.kind === 'toggle') return control
  return <StudioField label={def.label}>{control}</StudioField>
}

function createProblem(e: unknown): string {
  if (isConnectionLost(e)) return CONNECTION_LOST
  return e instanceof Error ? e.message : 'Could not create the draft. Try again.'
}

/** A brief carried in from somewhere the person already answered these questions (an app page's starter plan). */
export interface WizardBrief {
  topic?: string
  who?: string
  cadence?: string
}

export function CircleWizard({ starters = [], brief }: { starters?: WizardStarter[]; brief?: WizardBrief }) {
  const router = useRouter()
  // A carried brief skips the choice: the person already said what the Circle is, so it opens on their own idea.
  const [mode, setMode] = useState<Mode>(brief?.topic ? 'questions' : 'choose')
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  /** What is happening right now. The draft saves first and its editor can take a while to open. */
  const [progress, setProgress] = useState<string | null>(null)

  // The brief. These are QUESTIONS, not Circle fields: they steer what Vera writes and are
  // thrown away once the draft exists, so they are not in the manifest and never will be.
  const [topic, setTopic] = useState(brief?.topic ?? '')
  const [who, setWho] = useState(brief?.who ?? '')
  const [cadence, setCadence] = useState(brief?.cadence ?? '')
  const [primaryPillar, setPrimaryPillar] = useState<PillarSlug | null>(null)

  // Source material from the shared drop zone (an uploaded outline, a paste, or both).
  const [sourceText, setSourceText] = useState('')

  // Circle creation keeps human words; extraction does not offer a rewrite mode.
  const fidelity = 'exact' as const

  // Vera's drafted frame (the review step, editable).
  const [spark, setSpark] = useState<CircleSparkDraft | null>(null)

  // ── The pre-publish read (ADR-993 / ADR-995) ──
  //
  // ADVICE, never a gate: nothing is stored and "Create the draft" never waits on it.
  //
  // NO COVER OFFER HERE, and not by omission: the Circle manifest declares no image field, so
  // `coverOffer` would return null anyway, and `createDraftFromSparkAction` takes a frame with no
  // image to put one on. Declare a cover on the Circle and this is where it joins.
  const qualityState = useQualityCheck({
    entity: CIRCLE_MANIFEST.entity,
    read: () =>
      draftText([
        ['Name', spark?.name],
        ['About', spark?.oneLiner],
        ['Focus', spark?.primaryPillar],
      ]),
  })

  const generate = () => {
    setError(null)
    start(async () => {
      try {
        const res = await sparkPreviewAction({
          topic,
          who,
          primaryPillar,
          cadence: cadence.trim() || undefined,
          sourceText: sourceText.trim() || undefined,
          fidelity,
        })
        if (!res) {
          setError(
            sourceText.trim().length > 8000
              ? 'Those notes are too long to read in one go. Keep them under 8,000 characters and try again.'
              : 'Vera is offline right now. Fill in "What is it about" and your words come with you.',
          )
          return
        }
        setSpark(res)
        setMode('review')
      } catch (e) {
        setError(createProblem(e))
      }
    })
  }

  const create = () => {
    if (!spark || pending || progress) return
    setError(null)
    setProgress('Saving your draft…')
    start(async () => {
      try {
        const res = await createDraftFromSparkAction(spark)
        setProgress('Your draft is saved. Opening it now…')
        router.push(`/circles/${res.slug}/edit`)
      } catch (e) {
        setProgress(null)
        setError(createProblem(e))
      }
    })
  }

  const scratch = () => {
    if (pending || progress) return
    setError(null)
    setProgress('Saving your draft…')
    start(async () => {
      try {
        const res = await createBlankDraftAction()
        setProgress('Your draft is saved. Opening it now…')
        router.push(`/circles/${res.slug}/edit`)
      } catch (e) {
        setProgress(null)
        setError(createProblem(e))
      }
    })
  }

  // ── The choice ───────────────────────────────────────────────────────────────────────
  if (mode === 'choose') {
    const tiles = starters.slice(0, STARTER_TILES)
    return (
      <SparkShell
        eyebrow="New Circle"
        title="Start a Circle"
        description={
          tiles.length > 0
            ? 'A Circle is a small group that meets on a rhythm. Pick an idea to start from, or bring your own.'
            : 'A Circle is a small group that meets on a rhythm. Tell us your idea, or open a blank one.'
        }
        step={1}
        totalSteps={TOTAL_STEPS}
        hideProgress
        progress={progress}
        error={error}
      >
        {tiles.length > 0 && (
          <section aria-labelledby="circle-start-ideas">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="circle-start-ideas" className="text-body-sm font-semibold text-text">
                Pick an idea
              </h2>
              {starters.length > tiles.length && (
                <Link
                  href="/circles/templates"
                  className="inline-flex items-center gap-1 text-meta font-semibold text-primary-strong underline-offset-4 hover:underline"
                >
                  See all {starters.length} <ArrowRight className="h-3.5 w-3.5" aria-hidden />
                </Link>
              )}
            </div>
            <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
              {tiles.map((t) => (
                <li key={t.slug}>
                  <Link
                    href={`/circles/starter/${t.slug}`}
                    className="group block overflow-hidden rounded-card border border-border bg-surface transition-colors hover:border-primary/50"
                  >
                    <span className="relative block aspect-[4/3] overflow-hidden">
                      <TemplateCover
                        imageUrl={t.imageUrl}
                        name={t.name}
                        slug={t.slug}
                        primaryPillar={t.primaryPillar}
                        sizes="(max-width: 640px) 50vw, 170px"
                      />
                    </span>
                    <span className="block px-3 py-2 text-body-sm font-semibold leading-snug text-text">{t.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section aria-labelledby="circle-start-own" className={tiles.length > 0 ? 'mt-7' : undefined}>
          <h2 id="circle-start-own" className="text-body-sm font-semibold text-text">
            {tiles.length > 0 ? 'Or bring your own idea' : 'Bring your own idea'}
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <button type="button" onClick={() => setMode('questions')} disabled={pending || !!progress} className={OWN_DOOR}>
              <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-primary-strong" aria-hidden />
              <span className="min-w-0">
                <span className="block text-body-sm font-semibold text-text">Describe it</span>
                <span className="block text-meta leading-snug text-muted">
                  Answer a few short questions. Vera lays it out for you to edit.
                </span>
              </span>
            </button>
            <button type="button" onClick={scratch} disabled={pending || !!progress} className={OWN_DOOR}>
              <PenLine className="mt-0.5 h-5 w-5 shrink-0 text-primary-strong" aria-hidden />
              <span className="min-w-0">
                <span className="block text-body-sm font-semibold text-text">Blank Circle</span>
                <span className="block text-meta leading-snug text-muted">Open an empty one and write it yourself.</span>
              </span>
            </button>
          </div>
        </section>
      </SparkShell>
    )
  }

  // ── 2. The brief ──────────────────────────────────────────────────────────────────────
  if (mode === 'questions') {
    const fromOutline = sourceText.trim().length > 0
    return (
      <SparkShell
        eyebrow="New Circle"
        title="Tell Vera the basics"
        description={
          fromOutline
            ? 'Your outline becomes your About in your own words. Add any missing details.'
            : 'Write what your Circle is about and who it is for. Your words become your About.'
        }
        step={1}
        totalSteps={TOTAL_STEPS}
        stepLabel="A few questions"
        onBack={() => setMode('choose')}
        onNext={generate}
        nextLabel="Organize my Circle"
        nextDisabled={!topic.trim() && !fromOutline}
        busy={pending}
        progress={progress}
        error={error}
        exits={[{ label: 'Open a blank Circle instead', onSelect: scratch }]}
      >
        <div className="space-y-3">
          <StudioField label="What is it about">
            <Input
              autoFocus
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder="e.g. Trail running and coffee after"
            />
          </StudioField>
          <StudioField label="Who is it for">
            <Input
              value={who}
              onChange={(e) => setWho(e.target.value)}
              placeholder="e.g. Busy adults who want real friends"
            />
          </StudioField>
          {PILLAR_FIELD && (
            <Row
              def={PILLAR_FIELD}
              value={primaryPillar ?? ''}
              onChange={(next) => setPrimaryPillar(asPillar(next))}
            />
          )}
          <StudioField label="How it meets (optional)">
            <Input
              value={cadence}
              onChange={(e) => setCadence(e.target.value)}
              placeholder="e.g. Wednesdays evening, Saturday mornings"
            />
          </StudioField>
          {/* The upload-or-paste box. It only ever fed this brief, so it lives here, folded shut,
              rather than on the first screen (the manifest's `accepts: ['document', 'paste']`). */}
          <details className="rounded-card border border-border bg-surface px-4 py-3" open={fromOutline}>
            <summary className="cursor-pointer text-body-sm font-semibold text-text">Have notes or a doc already?</summary>
            <div className="mt-3">
              <SparkDropzone
                accepts={CIRCLE_MANIFEST.accepts ?? []}
                sourceText={sourceText}
                onSourceText={setSourceText}
                disabled={pending}
              />
            </div>
          </details>
          <p className="text-meta text-subtle">Vera keeps your words. You choose the name and write the details.</p>
        </div>
      </SparkShell>
    )
  }

  // ── 3. Review ─────────────────────────────────────────────────────────────────────────
  return (
    <SparkShell
      eyebrow="New Circle"
      title="Here is your Circle"
      description="Your words, organized for review. Choose a name and finish your About before creating the draft."
      step={2}
      totalSteps={TOTAL_STEPS}
      stepLabel="Review"
      onBack={() => setMode('choose')}
      backLabel="Start over"
      onNext={create}
      nextLabel="Create the draft"
      nextDisabled={!spark?.name.trim()}
      busy={pending}
        progress={progress}
      error={error}
    >
      {spark && (
        <div className="space-y-3">
          {SPARK_FIELDS.map((def) => (
            <Row
              key={def.path}
              def={def}
              value={readSpark(spark, def.path)}
              onChange={(next) => setSpark(writeSpark(spark, def.path, next))}
            />
          ))}

          <aside className="rounded-card border border-border bg-surface p-3 text-body-sm text-text" aria-label="Writing coach">
            <p className="font-semibold">Make it yours</p>
            <p>Who should feel welcome? What will you do together? Which rhythm and agreements would you choose as a group?</p>
          </aside>

          {/* Optional and skippable: a read before it goes out. */}
          <SparkOffers quality={qualityState.check} disabled={pending} />
        </div>
      )}
    </SparkShell>
  )
}
