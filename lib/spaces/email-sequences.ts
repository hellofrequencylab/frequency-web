import 'server-only'

// SEQUENCES IN THE EMAIL APP (EMAIL-194, canvas D6 / P7). One read for the list and one for a sequence, over the
// same loaders the old Automation page uses (sequences, rules, enrollment positions, per-step results), so the
// numbers here are the numbers there. Every write stays an existing automation action.

import { listSequencePositions, listSequenceStepStats, listSpaceRules, listSpaceSequences } from '@/lib/spaces/automation'
import type { SpaceAutomationRule, SpaceDripSequence } from '@/lib/spaces/automation-types'
import { buildSequenceFlow, sequencePeople, type FlowItem } from '@/lib/spaces/sequence-flow'
import type { StepStat } from '@/lib/spaces/sequence-step-stats'
import { sequenceStatus, startsWords, type SequenceStatus } from '@/lib/spaces/email-sequences-core'

export interface SequenceRow {
  id: string
  name: string
  /** "When someone joins a membership", ", sent as Personal" when it is personal. */
  starts: string
  status: SequenceStatus
  inIt: number
  clicked: number
  replied: number
}

function totals(stats: Record<string, StepStat> | null): { clicked: number; replied: number } {
  let clicked = 0
  let replied = 0
  for (const s of Object.values(stats ?? {})) {
    clicked += s.clicked
    replied += s.replied
  }
  return { clicked, replied }
}

async function rowFor(spaceId: string, seq: SpaceDripSequence, rules: SpaceAutomationRule[]): Promise<SequenceRow> {
  const [positions, stats] = await Promise.all([
    listSequencePositions(spaceId, seq.id).catch(() => null),
    listSequenceStepStats(spaceId, seq).catch(() => null),
  ])
  const people = positions ? sequencePeople(seq.steps, positions) : { inIt: 0, waiting: {} }
  return {
    id: seq.id,
    name: seq.name,
    starts: startsWords(buildSequenceFlow(seq, rules), seq.mode),
    status: sequenceStatus(seq.enabled, people.inIt, (positions ?? []).length),
    inIt: people.inIt,
    ...totals(stats),
  }
}

/** Every sequence of the Space, newest first, with who is in it and what it brought. Null when it cannot be read. */
export async function loadSequenceList(spaceId: string): Promise<SequenceRow[] | null> {
  try {
    const [sequences, rules] = await Promise.all([listSpaceSequences(spaceId), listSpaceRules(spaceId)])
    return await Promise.all(sequences.map((s) => rowFor(spaceId, s, rules)))
  } catch {
    return null
  }
}

export interface SequenceView {
  sequence: SpaceDripSequence
  flow: FlowItem[]
  status: SequenceStatus
  people: { inIt: number; waiting: Record<string, number> }
  stats: Record<string, StepStat>
}

/** One sequence top to bottom, with each email's results. Null when it is not this Space's or cannot be read. */
export async function loadSequenceView(spaceId: string, id: string): Promise<SequenceView | null> {
  try {
    const [sequences, rules] = await Promise.all([listSpaceSequences(spaceId), listSpaceRules(spaceId)])
    const sequence = sequences.find((s) => s.id === id)
    if (!sequence) return null
    const [positions, stats] = await Promise.all([
      listSequencePositions(spaceId, sequence.id).catch(() => null),
      listSequenceStepStats(spaceId, sequence).catch(() => null),
    ])
    const people = positions ? sequencePeople(sequence.steps, positions) : { inIt: 0, waiting: {} }
    return {
      sequence,
      flow: buildSequenceFlow(sequence, rules),
      status: sequenceStatus(sequence.enabled, people.inIt, (positions ?? []).length),
      people,
      stats: stats ?? {},
    }
  } catch {
    return null
  }
}
