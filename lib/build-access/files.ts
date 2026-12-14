// The /build library's downloadable files (SCAN-1619). Each PDF sits under public/downloads so its public URL stays
// the one the pages link, but the proxy never lets that URL be served as a static file: it rewrites the request to
// the gated route /build/file, which hands the PDF only to a viewer who may open the item it belongs to. Before this,
// the COO role PDF (working valuation, buy-in price, profit split) opened for anyone who had or guessed the address,
// while the page beside it sat behind the gate. PURE and edge-safe: the proxy imports it.

/** Public path -> the /build item whose grant opens it. */
export const GATED_BUILD_FILES: Readonly<Record<string, string>> = {
  '/downloads/frequency-coo-role-and-requirements.pdf': 'coo',
  '/downloads/frequency-coo-job-description.pdf': 'coo-job',
}

/** The gated route a protected file's request is rewritten to. */
export const BUILD_FILE_ROUTE = '/build/file'
