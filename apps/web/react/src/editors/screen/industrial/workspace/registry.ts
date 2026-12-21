export type IndustrialWorkspace = 'operations' | 'business' | 'dashboard' | 'production'

export interface IndustrialWorkspaceScope {
  businessProjectId: string
  pageUid: string
  sceneRef: string
}

export interface IndustrialActionOptions {
  signal: AbortSignal
  owner: string
  stop?(reason?: string): void
  claim?: boolean
}

export interface IndustrialWorkbench extends IndustrialWorkspaceScope {
  id: string
  workspace: IndustrialWorkspace
  process?: string
  getState(): Record<string, any>
  getObjects?(): Array<Record<string, any>>
  isObjectVisible?(ref: string): boolean
  setObjectVisible?(ref: string, visible: boolean): void | Promise<void>
  ready(): boolean
  activate(options: IndustrialActionOptions): void | Promise<void>
  execute(action: string, params: Record<string, any>, options: IndustrialActionOptions): unknown | Promise<unknown>
  executeUI?(action: string, params: Record<string, any>, options: IndustrialActionOptions): unknown | Promise<unknown>
  releaseOwner?(owner: string): void
}

export function createIndustrialWorkbenchRegistry() {
const workbenches = new Map<string, IndustrialWorkbench>()
const listeners = new Set<() => void>()
const waiting = new Set<() => void>()
const owners = new Map<string, IndustrialActionOptions>()
const selections = new Map<string, { owner: string; signal: AbortSignal; featureRef: string; entityRef: string; consumed: boolean }>()
let uiSequence = 0
const scopeKey = (scope: IndustrialWorkspaceScope) => JSON.stringify([scope.businessProjectId, scope.pageUid, scope.sceneRef])

const createIndustrialWorkbenchUIOwner = (componentId: string) => `${componentId}:workspace-ui:${++uiSequence}`

function onIndustrialWorkbenchChanged(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function takeOverIndustrialWorkbench(scope: IndustrialWorkspaceScope) {
  const key = scopeKey(scope), previous = owners.get(key)
  owners.delete(key)
  selections.delete(key)
  previous?.stop?.('工作台已由手动操作接管')
}

async function withIndustrialWorkbenchSelection<T>(
  scope: IndustrialWorkspaceScope | null,
  featureRef: string,
  entityRef: string,
  options: IndustrialActionOptions,
  work: () => Promise<T>
): Promise<T> {
  if (!scope || owners.get(scopeKey(scope))?.owner !== options.owner) return work()
  const key = scopeKey(scope)
  const selection = { owner: options.owner, signal: options.signal, featureRef, entityRef, consumed: false }
  selections.set(key, selection)
  try { return await work() }
  finally { if (selections.get(key) === selection) selections.delete(key) }
}

function consumeIndustrialWorkbenchSelectionEcho(scope: IndustrialWorkspaceScope, featureRef: string, entityRef: string): boolean {
  const key = scopeKey(scope), selection = selections.get(key)
  // SDK 选择会同步回发事件；只认当前 owner 发起的同一实例、同一对象的一次回声。
  if (!selection || selection.consumed || selection.signal.aborted || owners.get(key)?.owner !== selection.owner ||
    selection.featureRef !== featureRef || selection.entityRef !== entityRef) return false
  selection.consumed = true
  return true
}

function notifyIndustrialWorkbenchChanged() {
  for (const listener of [...listeners]) listener()
}

function registerIndustrialWorkbench(workbench: IndustrialWorkbench) {
  if (workbenches.has(workbench.id)) throw new Error('工业工作台登记 ID 已存在')
  workbenches.set(workbench.id, workbench)
  notifyIndustrialWorkbenchChanged()
  return () => {
    if (workbenches.get(workbench.id) !== workbench) return
    workbenches.delete(workbench.id)
    notifyIndustrialWorkbenchChanged()
  }
}

function listIndustrialWorkbenches(scope: IndustrialWorkspaceScope) {
  return [...workbenches.values()].filter(item =>
    item.businessProjectId === scope.businessProjectId && item.pageUid === scope.pageUid && item.sceneRef === scope.sceneRef
  )
}

function getIndustrialWorkbench(scope: IndustrialWorkspaceScope, workspace?: IndustrialWorkspace, process?: string) {
  if (process && workspace && workspace !== 'business') throw new Error('process 只用于 business 工序，请选择 business 工作台或省略 process')
  const targetWorkspace = workspace || (process ? 'business' : undefined)
  let matches = listIndustrialWorkbenches(scope).filter(item =>
    (!targetWorkspace || item.workspace === targetWorkspace) && (!process || item.process === process)
  )
  if (!process && matches.length > 1) {
    const active = matches.filter(item => item.getState().active === true)
    if (active.length || !workspace) matches = active
    else matches = matches.filter(item => item.getState().default === true)
  }
  if (matches.length > 1) throw new Error('工作台引用不唯一，请指定工作台和工序')
  return matches[0] || null
}

async function activateIndustrialWorkbench(
  scope: IndustrialWorkspaceScope,
  workspace: IndustrialWorkspace | undefined,
  process: string | undefined,
  options: IndustrialActionOptions
) {
  options.signal.throwIfAborted()
  const key = scopeKey(scope)
  return new Promise<IndustrialWorkbench>((resolve, reject) => {
    let activated: IndustrialWorkbench | null = null
    let activating = false
    let settled = false
    const finish = (error?: unknown, value?: IndustrialWorkbench) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      waiting.delete(cancelled)
      listeners.delete(check)
      options.signal.removeEventListener('abort', aborted)
      if (error) reject(error)
      else resolve(value!)
    }
    const aborted = () => finish(options.signal.reason || new Error('操作已停止'))
    const cancelled = () => finish(new Error('工作台作用域已关闭'))
    const check = () => {
      if (settled) return
      try {
        options.signal.throwIfAborted()
        const current = getIndustrialWorkbench(scope, workspace, process)
        if (!current) return
        if (activated && activated !== current) return finish(new Error('工作台已替换，请重新执行'))
        if (!activated) {
          if (!current.ready()) return
          activated = current
          if (options.claim === false && current.getState().active === true) {
            finish(undefined, current)
            return
          }
          activating = true
          const previous = owners.get(key)
          if (options.claim !== false && previous?.owner !== options.owner) {
            previous?.stop?.('工作台已被其它入口接管')
            options.signal.throwIfAborted()
            owners.set(key, options)
          }
          Promise.resolve(current.activate(options)).then(() => { activating = false; check() }, error => finish(error))
          return
        }
        if (!activating && current.ready()) finish(undefined, current)
      } catch (error) { finish(error) }
    }
    const timer = setTimeout(() => finish(new Error('工作台尚未就绪，请检查页面绑定')), 10000)
    listeners.add(check)
    waiting.add(cancelled)
    options.signal.addEventListener('abort', aborted, { once: true })
    check()
  })
}

function releaseIndustrialWorkbenchOwner(scope: IndustrialWorkspaceScope, owner: string) {
  if (owners.get(scopeKey(scope))?.owner === owner) owners.delete(scopeKey(scope))
  if (selections.get(scopeKey(scope))?.owner === owner) selections.delete(scopeKey(scope))
  for (const item of listIndustrialWorkbenches(scope)) item.releaseOwner?.(owner)
}

return { createIndustrialWorkbenchUIOwner, onIndustrialWorkbenchChanged, takeOverIndustrialWorkbench, withIndustrialWorkbenchSelection, consumeIndustrialWorkbenchSelectionEcho, notifyIndustrialWorkbenchChanged, registerIndustrialWorkbench, listIndustrialWorkbenches, getIndustrialWorkbench, activateIndustrialWorkbench, releaseIndustrialWorkbenchOwner,
  dispose() { for (const cancel of [...waiting]) cancel(); for (const [key, options] of [...owners]) { owners.delete(key); options.stop?.('工作台作用域已关闭'); for (const item of workbenches.values()) item.releaseOwner?.(options.owner); } selections.clear(); workbenches.clear(); notifyIndustrialWorkbenchChanged(); }
};
}
export type IndustrialWorkbenchRegistry = ReturnType<typeof createIndustrialWorkbenchRegistry>;
