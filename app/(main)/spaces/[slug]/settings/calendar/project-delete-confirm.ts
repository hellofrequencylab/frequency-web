import { askConfirm, type AskOptions } from '@/lib/ui/ask'

// DELETE FOREVER, ASKED TWICE AT MOST (owner 2026-12-01: "I want to be able to just delete a mutafucka
// and make it go away forever"). The first question is the delete itself and says there is no undo. A
// project that carries a deal asks a second one: delete the deal from the pipeline too, or keep it.

export const DELETE_PROJECT_CONFIRM =
  'Delete this project forever? Its to-dos, notes and penciled dates go with it. A date that already became an event keeps the event. This cannot be undone.'

export const DELETE_DEAL_TOO_CONFIRM =
  'Delete its deal from the pipeline too? If you keep it, it waits on the board with no project.'

type Ask = (message: string, options?: AskOptions) => boolean | Promise<boolean>

/** Ask before a delete. Null means the person backed out. */
export async function askDeleteProject(hasDeal: boolean, ask: Ask = askConfirm): Promise<{ withDeal: boolean } | null> {
  if (!(await ask(DELETE_PROJECT_CONFIRM))) return null
  return { withDeal: hasDeal ? await ask(DELETE_DEAL_TOO_CONFIRM, { yes: 'Delete the deal', no: 'Keep the deal' }) : false }
}
