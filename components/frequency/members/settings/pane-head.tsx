// The two headings a Settings pane uses. PaneHead opens the pane; PaneSubhead opens a group inside
// it and carries an id, so an old deep link (#appearance, #location, #connections ...) still lands on
// the controls it named after their tab was merged (settings-panes.tsx scrolls to it).

export function PaneHead({ title, intro }: { title: string; intro?: string }) {
  return (
    <div className="stack mc-gap-6">
      <span className="h2">{title}</span>
      {intro && <span className="t2">{intro}</span>}
    </div>
  )
}

export function PaneSubhead({ id, title, intro }: { id: string; title: string; intro?: string }) {
  return (
    <div id={id} className="stack mc-gap-6 scroll-mt-24">
      <span className="h3">{title}</span>
      {intro && <span className="t2">{intro}</span>}
    </div>
  )
}
