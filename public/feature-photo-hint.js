// THE LINKED FEATURE'S PHOTO, REQUESTED BEFORE THE STYLESHEETS ARRIVE (SCAN-1265).
// Loaded `async` by components/frequency/site/pages/features/frequency-features.tsx, which passes the data on
// this tag: data-f maps a feature hash to a photo index, data-p holds each photo's encoded path (or its whole
// srcset), data-t is the srcset template ('@' stands for the path) and data-s the sizes the <img> carries.
// An inline script waits for every stylesheet before it runs (about 1.8 s on a slow phone), an async one does
// not, so the /the-quest redirect's landing photo (#f-zaps) starts while the stylesheets are still loading.
// The preload uses the img's own srcset and sizes, so the browser reuses the response instead of fetching twice.
(function () {
  try {
    var d = document.currentScript && document.currentScript.dataset
    if (!d || !d.f) return
    var i = JSON.parse(d.f)[location.hash.slice(1)]
    if (i === undefined) return
    var e = JSON.parse(d.p)[i]
    var l = document.createElement('link')
    l.rel = 'preload'
    l.as = 'image'
    l.setAttribute('imagesrcset', e.indexOf(' ') < 0 ? d.t.split('@').join(e) : e)
    l.setAttribute('imagesizes', d.s)
    l.setAttribute('fetchpriority', 'high')
    document.head.appendChild(l)
  } catch (_e) {}
})()
