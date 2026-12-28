'use client'

import { useCallback, useMemo, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import { LoomPickerActionsProvider } from '@/components/loom/picker-actions-context'
import { websiteLoomScopes, websiteLoomScope, websiteLoomImages, uploadWebsiteLoomImage } from '@/lib/sites/editor/media-actions'
import { SiteMenuActionsProvider } from '@/components/spaces/site-menu-actions'
import { loadWebsiteMenu, saveWebsiteMenu, resetWebsiteMenu, saveWebsiteHeaderLogo, uploadWebsiteLogo } from '@/lib/sites/editor/menu-actions'
import { WebsiteFeatureSourceContext } from './feature-source-context'
import type { WebsiteFeatures } from '@/lib/sites/editor/live-data'
import { config } from '@/lib/page-editor/config'
import { requestWebsiteThemeTokens } from '@/lib/sites/editor/token-request-actions'
import { saveWebsiteDraft, saveWebsiteStyle, proposeWebsiteText, proposeWebsiteLayout, syncWebsitePresence, loadWebsiteFeatureSource, askVeraAboutWebsiteBlock, draftInfographicFromWords } from '@/lib/sites/editor/actions'
import type { WebsiteSnapshot } from '@/lib/sites/editor/state'
import { WebsiteEditorShell, type WebsiteEditorShellProps } from './shell'

// THE NEW BUILDER (BLD-101): loaded only when asked for, so the current editor's page carries none of it.
const BuilderShell = dynamic(() => import('@/components/builder/shell/builder-shell').then((m) => m.BuilderShell), { ssr: false, loading: () => <div role="status">Loading the builder…</div> })

export function ConnectedWebsiteEditor({ builder, tokenRequestsOpen = false, veraCoach = false, veraInfographic = false, ...props }: Omit<WebsiteEditorShellProps, 'onSave' | 'onPropose' | 'onLayout' | 'onPresence' | 'onStyle' | 'onTokenRequest' | 'onCoach' | 'onDraftInfographic' | 'config'> & { builder?: 'v3'; tokenRequestsOpen?: boolean; /** SITE_VERA_INFOGRAPHIC_ENABLED, read on the server: Vera drafts an infographic from pasted notes (LIVE-4947). */ veraInfographic?: boolean; /** EDITOR_CANVAS, read on the server: Vera's block coach on the selected section (LIVE-4636). */ veraCoach?: boolean }) {
  const host = props.host
  const [features, setFeatures] = useState<WebsiteFeatures>(() => (props.metadata?.websiteFeatures as WebsiteFeatures | undefined) ?? {})
  const [sourceError, setSourceError] = useState<string | null>(null)
  const sourceRequests = useRef(new Map<string, Promise<void>>())
  const loadSource = useCallback((blockId: string, source: string): Promise<void> => {
    const key = JSON.stringify([source, blockId])
    const existing = sourceRequests.current.get(key)
    if (existing) return existing
    const request = (async () => {
      try {
        const result = await loadWebsiteFeatureSource(host, source)
        if (result.ok) {
          setFeatures((previous) => ({ ...previous, [key]: result.items }))
          setSourceError(null)
        } else {
          setSourceError(result.error)
        }
      } catch {
        setSourceError('Could not load this content. Try selecting its source again.')
      }
    })().finally(() => {
      // Share only in-flight requests. Reselecting the source must read the latest rows.
      sourceRequests.current.delete(key)
    })
    sourceRequests.current.set(key, request)
    return request
  }, [host])
  const sources = useMemo(() => ({ load: loadSource, error: sourceError }), [loadSource, sourceError])
  const save = useCallback((revision: number, draft: WebsiteSnapshot, publish: boolean, scheduledAt?: string | null) => saveWebsiteDraft(host, revision, draft, publish, scheduledAt), [host])
  const propose = useCallback((request: string, value: string) => proposeWebsiteText(host, request, value), [host])
  const layout = useCallback((request: string, outline: Parameters<typeof proposeWebsiteLayout>[2], styleMenu?: Parameters<typeof proposeWebsiteLayout>[3], facts?: Parameters<typeof proposeWebsiteLayout>[4]) => proposeWebsiteLayout(host, request, outline, styleMenu, facts), [host])
  const draftInfographic = useCallback((notes: string) => draftInfographicFromWords(host, notes), [host])
  const coach = useCallback((input: Parameters<NonNullable<WebsiteEditorShellProps['onCoach']>>[0]) => askVeraAboutWebsiteBlock(host, input), [host])
  const style = useCallback((patch: Parameters<NonNullable<WebsiteEditorShellProps['onStyle']>>[0]) => saveWebsiteStyle(host, patch), [host])
  const presence = useCallback((cursor: Parameters<typeof syncWebsitePresence>[1]) => syncWebsitePresence(host, cursor), [host])
  const tokenRequest = useCallback((requests: { token: string; want: string; why: string }[]) => requestWebsiteThemeTokens(host, requests), [host])
  const media = useMemo(() => ({
    scopes: () => websiteLoomScopes(host),
    scope: (key: string) => websiteLoomScope(host, key),
    images: (key: string, options: Parameters<typeof websiteLoomImages>[2]) => websiteLoomImages(host, key, options),
    upload: (key: string, data: FormData) => uploadWebsiteLoomImage(host, key, data),
  }), [host])
  const menu = useMemo(() => ({
    load: () => loadWebsiteMenu(host),
    save: (value: Parameters<typeof saveWebsiteMenu>[1]) => saveWebsiteMenu(host, value),
    reset: () => resetWebsiteMenu(host),
    saveLogo: (logo: { mode: string; logoUrl: string | null }) => saveWebsiteHeaderLogo(host, logo),
    uploadLogo: (data: FormData) => uploadWebsiteLogo(host, data),
  }), [host])
  return <SiteMenuActionsProvider actions={menu}><LoomPickerActionsProvider actions={media}><WebsiteFeatureSourceContext.Provider value={sources}>{builder === 'v3' ? <BuilderShell {...props} metadata={{ ...props.metadata, websiteFeatures: features }} config={config} onSave={save} onPropose={propose} onLayout={layout} onStyle={style} /> : <WebsiteEditorShell {...props} metadata={{ ...props.metadata, websiteFeatures: features }} config={config} onSave={save} onPropose={propose} onLayout={layout} onPresence={presence} onStyle={style} onTokenRequest={tokenRequestsOpen ? tokenRequest : undefined} onCoach={veraCoach ? coach : undefined} onDraftInfographic={veraInfographic ? draftInfographic : undefined} />}</WebsiteFeatureSourceContext.Provider></LoomPickerActionsProvider></SiteMenuActionsProvider>
}
