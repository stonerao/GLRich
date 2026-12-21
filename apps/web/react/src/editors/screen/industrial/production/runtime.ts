import { sceneFeatureRef } from '../../monitor/scene-adapter'
import { sceneComponentType } from '../../monitor/scene-adapter'

export const PRODUCTION_STATUS_EVENT = 'glrich:production-status'
export interface ProductionContent {
  title?: string
  description?: string
  input?: string
  output?: string
  steps?: string[]
  chemistry?: string
  note?: string
}
export interface ProductionData extends ProductionContent {
  entityRef?: string
  processId?: string
  sourceName?: string
  source?: string
  metrics?: Array<{ id: string; name: string; value?: number | null; unit?: string }>
}
export interface ProductionStatus {
  active: boolean
  ready: boolean
  time: number
  duration?: number
  index: number
  phase: string
  mode: 'overview' | 'story'
  playing: boolean
  waitingReason: string
  error: string | null
  branch?: string
  detailsExpanded?: boolean
  content?: ProductionContent | null
  data?: ProductionData | null
  shipping?: string | null
  flags?: Record<string, boolean>
  display?: Record<string, boolean>
  following?: boolean
  followNotice?: string
  selection?: {
    id: string
    from: string
    to: string
    material: { name: string; form?: string }
    cargo: boolean
    slot: number
  } | null
}
export interface ProductionCatalog {
  stages: Array<{ id: string; title: string; description?: string; input?: string; output?: string; steps?: string[]; entityRef?: string; processId?: string }>
  branches: Array<{ id: string; label: string; description?: string }>
  links: Array<{ id: string; from: string; to: string; kind: string; materialId: string; cargoCount?: number }>
  materials: Record<string, { name: string; form?: string }>
  duration: number
}
export interface ProductionTarget {
  featureRef: string
  name: string
  status: ProductionStatus
  catalog: ProductionCatalog | null
}
export type ProductionCommand =
  | { action: 'inspect'; featureRef?: string }
  | ({ featureRef: string } & (
      | { action: 'enter' | 'play' | 'pause' | 'exit' | 'followCargo' | 'exitFollow' | 'clearSelection' }
      | { action: 'seek'; seconds: number }
      | { action: 'selectStage'; index: number }
      | { action: 'stepStage'; direction: -1 | 1 }
      | { action: 'setMode'; mode: 'overview' | 'story' }
      | { action: 'setBranch' | 'setDisplay'; key: string; enabled: boolean }
      | { action: 'setDetailsExpanded'; expanded: boolean }
      | { action: 'selectCargo'; linkId: string; slot: number | null }
    ))
export type ProductionAction =
  Exclude<ProductionCommand, { action: 'inspect' }> extends infer T
    ? T extends { featureRef: string }
      ? Omit<T, 'featureRef'>
      : never
    : never

type ProductionLease = { owner: string | symbol; pending?: Promise<void>; releasing?: Promise<void> }
const productionLeases = new WeakMap<object, ProductionLease>()
const productionControlOwners = new WeakMap<object, Map<string, string>>()

export function productionControlOwner(scope: object, componentId: string) {
  let owners = productionControlOwners.get(scope)
  if (!owners) { owners = new Map(); productionControlOwners.set(scope, owners) }
  let owner = owners.get(componentId)
  if (!owner) { owner = `${componentId}:production-ui:${crypto.randomUUID()}`; owners.set(componentId, owner) }
  return owner
}

export function bindProductionRuntime(componentId: string, getScene: () => any, onStatus?: (event: { componentId: string; featureRef: string; status: ProductionStatus }) => void) {
  const bindings = new Map<any, () => void>()
  const owned = new Map<any, ProductionLease>(), defaultOwner = Symbol(componentId)
  let disposed = false
  const components = (): any[] =>
    [...(getScene()?.componentManager?.components || getScene()?.components || new Map()).values()].filter(
      item => sceneComponentType(item) === 'ProductionFlow'
    )
  const snapshot = (item: any): ProductionTarget => ({
    featureRef: sceneFeatureRef(item),
    name: item.name,
    status: item.getStatus(),
    catalog: item.getCatalog()
  })
  function sync() {
    const current = new Set(components())
    for (const [item, off] of bindings)
      if (!current.has(item)) {
        off()
        bindings.delete(item)
      }
    for (const item of current) {
      if (bindings.has(item)) continue
      const state = (status: ProductionStatus) => onStatus?.({ componentId, featureRef: sceneFeatureRef(item), status })
      item.on('stateChanged', state)
      item.on('ready', state)
      bindings.set(item, () => {
        item.off('stateChanged', state)
        item.off('ready', state)
      })
    }
  }
  sync()
  const timer = setInterval(sync, 1000)
  return {
    async execute(command: ProductionCommand, options?: { owner: string }) {
      if (disposed) throw new Error('场景已关闭')
      sync()
      const available = components()
      if (command.action === 'inspect') {
        if (options?.owner) for (const target of available) {
          const lease = productionLeases.get(target)
          if (lease?.owner === options.owner) owned.set(target, lease)
        }
        return { sources: available.map(snapshot) }
      }
      if (
        ![
          'enter',
          'play',
          'pause',
          'exit',
          'seek',
          'selectStage',
          'stepStage',
          'setMode',
          'setBranch',
          'setDisplay',
          'selectCargo',
          'followCargo',
          'exitFollow',
          'clearSelection',
          'setDetailsExpanded'
        ].includes(command.action)
      )
        throw new Error('不支持的生产控制动作')
      const matches = available.filter(item => sceneFeatureRef(item) === command.featureRef)
      if (matches.length !== 1)
        throw new Error(matches.length ? '生产组件引用不唯一' : '未找到指定 ProductionFlow 实例')
      const target = matches[0]
      const owner = options?.owner || defaultOwner
      let lease: ProductionLease | null = null
      let pendingRelease: Promise<void> | undefined
      if (command.action !== 'setDetailsExpanded') {
        const previous = productionLeases.get(target)
        pendingRelease = previous?.releasing || previous?.pending
        lease = previous?.owner === owner && !previous.releasing ? previous : { owner, pending: pendingRelease }
        productionLeases.set(target, lease)
        owned.set(target, lease)
      }
      if (pendingRelease) {
        try { await pendingRelease } finally { if (lease?.pending === pendingRelease) delete lease.pending }
        if (disposed || !components().includes(target) || productionLeases.get(target) !== lease) throw new Error('生产组件或控制权已更换，请重新操作')
        if (command.action === 'exit' && !target.getStatus().active) {
          productionLeases.delete(target); owned.delete(target)
          return { sources: components().map(snapshot), selected: snapshot(target) }
        }
      }
      if (!['enter', 'exit', 'setDetailsExpanded'].includes(command.action) && !target.getStatus().active) {
        if (await target.enter() === false) throw new Error('生产进入操作已失效，请重新操作')
      }
      if (disposed || !components().includes(target)) throw new Error('生产组件已更换，请重新操作')
      if (lease && productionLeases.get(target) !== lease) throw new Error('生产控制权已转移，请重新操作')
      let result: unknown
      switch (command.action) {
        case 'enter':
          result = await target.enter()
          break
        case 'play':
          result = await target.play()
          break
        case 'pause':
          result = await target.pause()
          break
        case 'exit': {
          const pending = Promise.resolve(target.exit()).then(value => { if (value === false) throw new Error('当前生产实例没有取得演示控制权') })
          lease!.releasing = pending
          try { await pending; result = true } finally { if (lease!.releasing === pending) delete lease!.releasing }
          break
        }
        case 'seek':
          result = await target.seek(command.seconds)
          break
        case 'selectStage':
          result = await target.selectStage(command.index)
          break
        case 'stepStage':
          result = await target.stepStage(command.direction)
          break
        case 'setMode':
          result = target.setMode(command.mode)
          break
        case 'setBranch':
          result = target.setBranch(command.key, command.enabled)
          break
        case 'setDisplay':
          result = target.setDisplay(command.key, command.enabled)
          break
        case 'selectCargo':
          result = target.selectCargo(command.linkId, command.slot)
          break
        case 'followCargo':
          result = target.followCargo()
          break
        case 'exitFollow':
          result = target.exitFollow()
          break
        case 'clearSelection':
          result = target.clearSelection()
          break
        case 'setDetailsExpanded':
          result = target.setDetailsExpanded(command.expanded)
          break
        default:
          throw new Error('不支持的生产控制动作')
      }
      if (result === false) throw new Error('当前生产实例没有取得演示控制权')
      if (disposed || !components().includes(target)) throw new Error('生产组件已更换，请重新操作')
      if (lease && productionLeases.get(target) !== lease) throw new Error('生产控制权已转移，请重新操作')
      if (command.action === 'exit' && lease) { productionLeases.delete(target); owned.delete(target) }
      return { sources: components().map(snapshot), selected: snapshot(target) }
    },
    async releaseOwner(owner: string) {
      await Promise.all([...owned].map(async ([target, lease]) => {
        if (lease.owner !== owner) return
        const forget = () => { if (owned.get(target) === lease) owned.delete(target) }
        if (productionLeases.get(target) !== lease) { forget(); return }
        const release = lease.releasing || (lease.releasing = (async () => {
          if (lease.pending) await lease.pending
          if (productionLeases.get(target) !== lease) return
          const result = await target.exit()
          if (result === false && target.getStatus().active) throw new Error('生产实例未能退出')
          if (productionLeases.get(target) === lease) productionLeases.delete(target)
        })())
        try {
          await release
          forget()
        } catch (error) {
          if (productionLeases.get(target) !== lease) { forget(); return }
          throw error
        } finally { if (lease.releasing === release) delete lease.releasing }
      }))
    },
    dispose() {
      disposed = true
      clearInterval(timer)
      for (const off of bindings.values()) off()
      bindings.clear()
    }
  }
}
