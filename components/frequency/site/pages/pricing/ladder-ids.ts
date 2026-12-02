// The plan ladder's shared ids and step type. A plain module, not the client island, so the server page can
// call these while it renders the panels (a function exported from a 'use client' file cannot be called on
// the server).

export type LadderStepId = 'member' | 'crew' | 'business' | 'collective'

/** The ids the tabs and panels share, so the server-rendered panels can name their tab. */
export const ladderTabId = (id: LadderStepId) => `pl-tab-${id}`
export const ladderPanelId = (id: LadderStepId) => `pl-panel-${id}`
