import { observeTool as observe } from '@/lib/apps/tool-observation'

type Output = 'svg' | 'json' | 'png'

/** In-memory per result. Each export is a proxy, never a confirmed file write.
 * No attempt identifier, document, account or destination URL is needed. */
export function resultCounter(tool: 'maps' | 'qr', sample: boolean) {
  let counted = false
  const path = tool === 'qr' ? '/tools/qr' : '/tools/mindmap'
  return (format: Output) => {
    const kind = counted ? 'repeat_download' : 'task_complete'
    counted = true
    observe(kind, { tool, sample, format, proxy: 'download_started' }, { surface: 'tools', path })
  }
}
