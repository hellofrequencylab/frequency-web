// UI-safe definitions only. Sources and destinations describe this Space's read-only review.
export const RECIPES = [
  {
    id: 'today', title: 'Today',
    description: 'Prioritize overdue work, upcoming deadlines and email issues.',
    source: 'Space tasks and email campaigns', destination: 'Daily priorities',
  },
  {
    id: 'email-queue', title: 'Email queue',
    description: 'Review drafts, upcoming campaigns and failed sends before taking action.',
    source: 'Space email campaigns', destination: 'Email review checklist',
  },
  {
    id: 'host-moments', title: 'Host moments',
    description: 'Find recent public listings to celebrate and older event drafts to revisit.',
    source: 'Space calendar', destination: 'Host follow-up ideas',
  },
  {
    id: 'local-pulse', title: 'Local pulse',
    description: 'Prepare a two-week roundup from public events on this Space’s own calendar.',
    source: 'Public Space events', destination: 'Roundup notes',
  },
  {
    id: 'local-saturation', title: 'Local reach',
    description: 'Check which QR codes have activity before planning another local placement.',
    source: 'Space QR codes', destination: 'Placement checklist',
  },
  {
    id: 'neighborhood-activation', title: 'Neighborhood activation',
    description: 'Compare recent follows and choose a next step for local discovery.',
    source: 'Space follows', destination: 'Community outreach ideas',
  },
  {
    id: 'paid-ads', title: 'Paid ads readiness',
    description: 'Review profile activity and tracking before considering an ad.',
    source: 'Space profile views and clicks', destination: 'Landing page checklist',
  },
  {
    id: 'site-improvement', title: 'Site improvement',
    description: 'Check published pages for missing search titles and descriptions.',
    source: 'Space page editor', destination: 'Site review priorities',
  },
] as const
