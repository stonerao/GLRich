import { createValueSignal } from '@w3d/screen-core'

export interface IndustrialRunContext {
  runId: string
  callId: string
  userInput: string
  signal: AbortSignal
  owner: string
  onRelease(cleanup: () => void): void
  retain(key: string): () => void
  stop(reason?: string): void
}

interface RunEntry { abort: AbortController; cleanups: Set<() => void>; holds: Set<string>; finished: boolean; finalizing: boolean }
export function createIndustrialRunRegistry() {
const runs = new Map<string, RunEntry>()
const industrialRetainedRunIds = createValueSignal<string[]>([])
const publish = () => { industrialRetainedRunIds.value = [...runs].filter(([, entry]) => entry.holds.size && !entry.abort.signal.aborted).map(([id]) => id) }
function releaseRun(runId: string, run: RunEntry) {
  if (run.finalizing) return
  run.finalizing = true
  run.holds.clear()
  try { for (const cleanup of [...run.cleanups]) cleanup() }
  finally {
    run.cleanups.clear()
    run.finalizing = false
    if (run.finished) runs.delete(runId)
    publish()
  }
}

function stopIndustrialAgentRun(runId: string, reason = '操作已停止') {
  const run = runs.get(runId)
  if (!run) return
  run.abort.abort(new Error(reason))
  releaseRun(runId, run)
}

function finishIndustrialAgentRun(runId: string) {
  const run = runs.get(runId)
  if (!run) return
  run.finished = true
  if (!run.holds.size || run.abort.signal.aborted) releaseRun(runId, run)
  else publish()
}

function industrialRunContext(runId: string, callId: string, userInput: string, signal?: AbortSignal): IndustrialRunContext {
  let run = runs.get(runId)
  if (!run) {
    run = { abort: new AbortController(), cleanups: new Set(), holds: new Set(), finished: false, finalizing: false }
    runs.set(runId, run)
  }
  const entry = run
  if (signal) {
    const abort = () => stopIndustrialAgentRun(runId, signal.reason?.message || '操作已停止')
    if (signal.aborted) abort()
    else {
      signal.addEventListener('abort', abort, { once: true })
      entry.cleanups.add(() => signal.removeEventListener('abort', abort))
    }
  }
  return {
    runId, callId, userInput, owner: `industrial-agent:${runId}`,
    signal: entry.abort.signal,
    onRelease: cleanup => entry.cleanups.add(cleanup),
    retain: key => {
      entry.holds.add(key); publish()
      return () => { entry.holds.delete(key); if (entry.finished && !entry.holds.size) releaseRun(runId, entry); else publish() }
    },
    stop: reason => stopIndustrialAgentRun(runId, reason)
  }
}


return { industrialRetainedRunIds, stopIndustrialAgentRun, finishIndustrialAgentRun, industrialRunContext, dispose() { for (const id of [...runs.keys()]) { stopIndustrialAgentRun(id); finishIndustrialAgentRun(id); } } };
}
export type IndustrialRunRegistry = ReturnType<typeof createIndustrialRunRegistry>;

export function requireUserValues(context: IndustrialRunContext, input: Record<string, any>, fields: string[]) {
  for (const field of fields) {
    const value = input[field]
    if (value === undefined) continue
    const text = String(value)
    const explicit = typeof value === 'number'
      ? new RegExp(`(^|[^\\d.])${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^\\d.]|$)`).test(context.userInput)
      : context.userInput.includes(text)
    if (!explicit) throw new Error(`${field} 必须由用户明确提供，请补充具体值；不会代填负责人、期限、说明或数值`)
  }
}
