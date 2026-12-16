import type { PresentationDefaults } from './index'
import celestialTable from './celestial-table'

// Celestial (public twin of The Celestial Table, lib/theme/celestial.ts): the same default variant per role, read from the one
// design. The owner's own pick on a block still wins.
export default { ...celestialTable } satisfies PresentationDefaults
