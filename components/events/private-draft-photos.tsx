// PRIVATE CLAIM DRAFT PHOTOS (LIVE-3263). The organizer's own photos, from the page a FlowWeb hunt found
// their event on, shown ONLY inside their private draft preview so they can see the whole thing before they
// decide. They are never copied to our storage and never shown on a public page: publishing drops them, and
// the 30-day delete takes the rest. Plain <img> with no referrer, since these are their addresses, not ours.

export function PrivateDraftPhotos({ urls }: { urls: string[] }) {
  if (urls.length === 0) return null
  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {urls.map((u) => (
        // eslint-disable-next-line @next/next/no-img-element -- the organizer's own photo, preview only, not a build asset
        <img
          key={u}
          src={u}
          alt="From the organizer's own page"
          loading="lazy"
          referrerPolicy="no-referrer"
          className="aspect-square w-full rounded-control border border-border object-cover"
        />
      ))}
    </div>
  )
}
