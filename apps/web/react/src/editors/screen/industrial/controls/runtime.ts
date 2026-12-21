import { sceneFeatureRef } from '../../monitor/scene-adapter'
import { sceneComponentType } from '../../monitor/scene-adapter'
import type { IndustrialHostState } from '../../w3d/industrial/model'
import type { IndustrialControlSnapshot, IndustrialVisualCommand, VisualSource } from './model'

export function bindIndustrialControls(getScene: () => any) {
  const leases = new Map<any, { kind: 'patrol' | 'tracker'; owner: string }>()
  const visibilityLeases = new Map<any, Set<string>>()
  let disposed = false
  function release(target: any, kind: 'patrol' | 'tracker', owner: string) {
    const result = kind === 'patrol' ? target.releaseRuntimeView(owner) : target.releaseRuntimeFollow(owner)
    if (result !== false && result?.success !== false && leases.get(target)?.owner === owner) leases.delete(target)
    return result
  }
  function sources() {
    const scene = getScene()
    const components: any[] = [...(scene?.componentManager?.components || scene?.components || new Map()).values()]
    for (const [target, lease] of leases) if (!components.includes(target)) { release(target, lease.kind, lease.owner); leases.delete(target) }
    for (const [target, owners] of visibilityLeases) if (!components.includes(target)) { for (const owner of owners) target.restoreVisibility(owner); visibilityLeases.delete(target) }
    return components.filter(target => target.config?.industrial?.enabled === true)
  }
  function snapshot(context: IndustrialHostState): IndustrialControlSnapshot {
    const components = sources()
    const list = (type: string): VisualSource[] => components.filter(target => sceneComponentType(target) === type).map(target => ({ ref: sceneFeatureRef(target), name: target.name, status: target.getStatus() }))
    return { context, controls: getScene()?.getRuntimeService('industrial')?.getControlState() || null, patrols: list('InspectionPatrol'), trackers: list('RealtimeEntityTracker') }
  }
  return {
    async execute(command: IndustrialVisualCommand, context: IndustrialHostState) {
      if (disposed) throw new Error('场景已关闭')
      if (command.action === 'inspect') return snapshot(context)
      if (context.phase !== 'ready') throw new Error(context.message || '工业运行尚未就绪')
      const type = command.kind === 'patrol' ? 'InspectionPatrol' : 'RealtimeEntityTracker'
      const targets = sources().filter(target => sceneComponentType(target) === type && sceneFeatureRef(target) === command.featureRef)
      if (targets.length !== 1) throw new Error(targets.length ? '工业场景功能引用不唯一' : '未找到指定工业场景功能')
      const target = targets[0]
      if ('entityRef' in command && !target.getEntity(command.entityRef)) throw new Error('目标不在该场景功能的实体集合中')
      let result: unknown
      switch (command.action) {
        case 'select': result = target.selectEntity(command.entityRef); break
        case 'focus': result = target.focusEntity(command.entityRef); break
        case 'category': result = target.setCategory(command.category); break
        case 'clearSelection': {
          const status = target.getStatus()
          const viewOwner = command.kind === 'patrol' ? status.view?.owner : status.runtimeFollow?.owner
          if (viewOwner) {
            const released = await (command.kind === 'patrol' ? target.releaseRuntimeView(viewOwner) : target.releaseRuntimeFollow(viewOwner))
            if (released === false || released?.success === false) throw new Error('当前对象视角未能释放')
            if (leases.get(target)?.owner === viewOwner) leases.delete(target)
          }
          result = target.clearSelection(); break
        }
        case 'visibilityFilter': result = target.setVisibleEntities(command.ids, { owner: command.owner }); break
        case 'entityVisibility': result = target.setEntityVisible(command.entityRef, command.visible, { owner: command.owner }); break
        case 'restoreVisibility': result = target.restoreVisibility(command.owner); break
        case 'tracks': result = target.setTracks(command.tracks); break
        case 'view':
          result = target.beginRuntimeView(command.owner, command.mode, command.entityRef)
          break
        case 'follow':
          result = target.beginRuntimeFollow(command.owner, command.entityRef)
          break
        case 'release': result = release(target, command.kind, command.owner); break
      }
      result = await result
      if (result === false || (result as { success?: boolean })?.success === false) throw new Error('场景功能尚未就绪或控制权已被其它入口占用')
      if (command.action === 'visibilityFilter' || command.action === 'entityVisibility') {
        if (disposed || !sources().includes(target)) {
          const restored = await target.restoreVisibility(command.owner)
          if (restored === false || restored?.success === false) throw new Error('场景已更换，临时显隐恢复失败')
          throw new Error('场景功能已更换')
        }
        if (!visibilityLeases.has(target)) visibilityLeases.set(target, new Set())
        visibilityLeases.get(target)!.add(command.owner)
      }
      if (command.action === 'restoreVisibility') {
        const owners = visibilityLeases.get(target)
        owners?.delete(command.owner)
        if (!owners?.size) visibilityLeases.delete(target)
      }
      if (command.action === 'view' || command.action === 'follow') {
        if (disposed || !sources().includes(target)) { release(target, command.kind, command.owner); throw new Error('场景功能已更换') }
        leases.set(target, { kind: command.kind, owner: command.owner })
      }
      if (disposed) throw new Error('场景已关闭')
      return snapshot(context)
    },
    dispose() { disposed = true; for (const [target, lease] of leases) release(target, lease.kind, lease.owner); for (const [target, owners] of visibilityLeases) for (const owner of owners) target.restoreVisibility(owner); visibilityLeases.clear() }
  }
}
