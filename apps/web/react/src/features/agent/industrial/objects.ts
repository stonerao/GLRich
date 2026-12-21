import { Box3, Frustum, Matrix4, Vector3 } from 'three'
import { sceneFeatureRef } from '../../../editors/screen/monitor/scene-adapter'
import type { IndustrialWorkbench } from '../../../editors/screen/industrial/workspace/registry'
import { INDUSTRIAL_READ_BUDGET, industrialReadBytes } from './state'

interface IndustrialObjectExtent {
  box: Box3 | null
  position: Vector3
  anchor: Vector3 | null
  size: Array<number | null> | null
  source: string
}

export interface IndustrialObject {
  ref: string
  name: string
  kind: string
  source: 'operations' | 'business' | 'model' | 'vegetation'
  nativeId: string
  aliases?: string[]
  featureRef?: string
  area?: string
  data?: Record<string, any>
  live?: boolean
  spatial?(): IndustrialObjectExtent
  bounds(): Box3
  visible(): boolean
  targets: Array<{ key: object | string; get(): boolean; set(visible: boolean, owner?: string): void | Promise<void>; restore?(owner: string): unknown }>
}

export function sceneComponents(scene: any): any[] {
  return [...(scene?.componentManager?.components || scene?.components || new Map()).values()]
}

export function componentsOfType(scene: any, type: string) {
  const constructor = scene?.componentManager?.registry?.get(type)
  return sceneComponents(scene).filter(item => constructor ? item instanceof constructor : item.constructor?.name === type)
}

export function uniqueReference<T>(items: T[], reference: string, keys: (item: T) => string[], label: string): T {
  const exact = items.filter(item => keys(item).includes(reference))
  if (exact.length !== 1) throw new Error(exact.length ? `${label}引用不唯一，请查询后使用完整引用` : `未找到${label}：${reference}`)
  return exact[0]
}

const nodeVisible = (node: any): boolean => {
  for (let current = node; current; current = current.parent) if (!current.visible) return false
  return true
}

const classifyAluminaModel = (name: string) => {
  if (/路灯|灯柱/.test(name)) return '路灯'
  if (/管道|管线/.test(name)) return '管道'
  if (/地面|路面|铺地|地坪|草|人行道/.test(name)) return '地面'
  if (/厂房|房|楼|宿舍|食堂|站|仓/.test(name)) return '建筑'
  return '设备与构筑物'
}

function physicalModelBounds(root: any) {
  const box = new Box3()
  root.updateWorldMatrix(true, true)
  const visit = (node: any, includeRoot = false) => {
    if (!includeRoot && node.visible === false || node.isSprite || node.isLine || node.isPoints || node.userData?.isLabel3D) return
    if (node.isLOD) {
      const near = node.levels[0]?.object
      if (near) visit(near, true)
      return
    }
    if (node.isMesh) {
      if (node.isSkinnedMesh || node.isInstancedMesh) node.computeBoundingBox()
      else if (!node.geometry.boundingBox) node.geometry.computeBoundingBox()
      const local = node.isSkinnedMesh || node.isInstancedMesh ? node.boundingBox : node.geometry.boundingBox
      if (local) box.union(local.clone().applyMatrix4(node.matrixWorld))
    }
    for (const child of node.children) visit(child)
  }
  visit(root, true)
  return box
}

function modelInstances(scene: any, runtime: any) {
  const models = componentsOfType(scene, 'ModelLoader').filter(component => component.getModel())
  const trackers = componentsOfType(scene, 'RealtimeEntityTracker').filter(component => component.config?.industrial?.enabled)
  const flows = componentsOfType(scene, 'ProductionFlow')
  const factoryRefs = [
    ...(runtime?.config?.dataSources || []).map((source: any) => source.params?.sceneModelRef),
    ...trackers.map(component => component.config.industrial.factoryModelRef),
    ...flows.map(component => component.config.factoryModelRef)
  ].filter(Boolean)
  const prototypeRefs = [
    ...trackers.flatMap(component => Object.values(component.config.industrial.models || {}).map((model: any) => model.modelRef)),
    ...flows.map(component => component.config.vehicleModelRef)
  ].filter(Boolean)
  const referenced = (reference: string) => uniqueReference(models, reference, component => [sceneFeatureRef(component), component.name, component.uuid], '模型')
  const factories = new Set(factoryRefs.map(referenced)), prototypes = new Set(prototypeRefs.map(referenced))
  // 运行实体已单独索引；只排除契约明确引用的原型资源，不按名称或隐藏状态猜测用途。
  return models.filter(component => !prototypes.has(component) || factories.has(component))
}

function businessObjects(runtime: any, dynamic: any[]): any[] {
  const catalog = runtime?.profile
    ? [...runtime.profile.processEntities, ...runtime.profile.entities]
    : (runtime?.config?.objects || []).filter((item: any) => ['process', 'area'].includes(item.kind))
      .map((item: any) => ({ ...item.source, id: item.ref, name: item.name, position: item.position, kind: item.source?.kind || item.kind }))
  // 工序视图只返回当前子集；完整目录常驻，相同原生 ID 的实时结果覆盖目录摘要。
  const objects = new Map<string, any>(catalog.map((item: any) => [item.id, { ...item, dataSource: '对象目录，实时指标需进入对应工序' }]))
  for (const item of dynamic) objects.set(item.id, item)
  return [...objects.values()]
}

export class IndustrialObjectIndex {
  constructor(readonly scene: any, readonly workspaces: () => IndustrialWorkbench[] = () => []) {}

  records(): IndustrialObject[] {
    const rows: IndustrialObject[] = []
    const runtime = this.scene.getRuntimeService('industrial')
    const models = modelInstances(this.scene, runtime)
    const meshes: any[] = []
    for (const component of models) {
      const root = component.getModel()
      root.updateWorldMatrix(true, true)
      root.traverse((mesh: any) => {
        if (!mesh.isMesh) return
        meshes.push(mesh)
        rows.push({
          ref: `model:${sceneFeatureRef(component)}:${mesh.uuid}`, nativeId: mesh.uuid,
          featureRef: sceneFeatureRef(component), name: mesh.name || mesh.uuid,
          aliases: [mesh.name?.replace(/^attached_|^attach_/, '')].filter(Boolean),
          kind: runtime?.config?.profile === 'alumina' ? classifyAluminaModel(mesh.name || mesh.uuid) : '模型网格', source: 'model',
          bounds: () => new Box3().setFromObject(mesh), visible: () => nodeVisible(mesh),
          targets: [{ key: mesh, get: () => mesh.visible, set: visible => { mesh.visible = visible } }]
        })
      })
    }
    const operational = runtime?.getStatus()?.objects || []
    const processSpace = this.scene.getRuntimeService('processSpace')
    const dynamicBusiness = processSpace?.getEntities() || []
    const liveBusinessIds = new Set(dynamicBusiness.map((item: any) => item.id))
    const business = businessObjects(runtime, dynamicBusiness)
    for (const [source, entities] of [['operations', operational], ['business', business]] as const) {
      for (const entity of entities) {
        const workspaces = this.workspaces().filter(item => item.workspace === source && item.getObjects?.().some(row => row.id === entity.id))
        const workspace = workspaces.length === 1 ? workspaces[0] : undefined
        const names = entity.kind === '工序'
          ? business.filter(item => item.processId === entity.targetProcess).flatMap(item => item.meshNames || [])
          : entity.meshNames || []
        const nodes = meshes.filter(mesh => names.includes(mesh.name))
        const features = source === 'operations'
          ? sceneComponents(this.scene).filter(component => component.config?.industrial?.enabled && component.getEntity?.(entity.id))
          : []
        const feature = features.length === 1 ? features[0] : undefined
        const runtimeVisibility = () => feature?.getVisibilityState?.()?.entities.find((item: any) => item.id === entity.id)
        const targets: IndustrialObject['targets'] = nodes.map(node => ({ key: node, get: () => node.visible, set: (visible: boolean) => { node.visible = visible } }))
        if (feature?.setEntityVisible && feature?.restoreVisibility) targets.push({
          key: `operations:${feature.uuid || sceneFeatureRef(feature)}:${entity.id}`,
          get: () => runtimeVisibility()?.visible === true,
          set: (visible, owner) => { feature.setEntityVisible(entity.id, visible, { owner }) },
          restore: owner => feature.restoreVisibility(owner)
        })
        if (source === 'business' && workspace?.setObjectVisible && workspace.isObjectVisible) targets.push({
          key: `${workspace.id}:${entity.id}`, get: () => workspace.isObjectVisible!(entity.id),
          set: (visible: boolean) => workspace.setObjectVisible!(entity.id, visible)
        })
        const spatial = (): IndustrialObjectExtent => {
          const position = entity.position
          const anchor = Array.isArray(position) && position.length === 3 && position.every(Number.isFinite) ? new Vector3(...position) : null
          const box = new Box3()
          let boundsSource = 'mapped-model-geometry'
          for (const node of nodes) box.expandByObject(node)
          if (box.isEmpty()) {
            // 只读实体自己的模型分支，近档之外的LOD、标签、轨迹与选框不属于物理范围。
            const trackedModel = feature?.entities?.get(entity.id)?.visualRoot
            const patrolModel = feature?._industrial?.entries?.get(entity.id)?.model
            const model = trackedModel || patrolModel
            if (model) { box.copy(physicalModelBounds(model)); boundsSource = trackedModel ? 'tracker-near-lod-geometry' : 'patrol-model-geometry' }
          }
          if (!box.isEmpty()) {
            const center = box.getCenter(new Vector3())
            return { box, anchor, position: source === 'operations' && ['vehicle', 'person', 'drone', 'robot'].includes(entity.type) && anchor ? anchor : center,
              size: box.getSize(new Vector3()).toArray(), source: boundsSource }
          }
          if (!anchor) throw new Error(`对象缺少实际空间位置：${entity.id}`)
          const size = entity.size
          if (Array.isArray(size) && [2, 3].includes(size.length) && size.every(value => Number.isFinite(value) && value >= 0)) {
            const dimensions = [size[0], size[2] ?? null, size[1]]
            box.setFromCenterAndSize(anchor, new Vector3(size[0], size[2] ?? 0, size[1]))
            return { box, anchor, position: anchor, size: dimensions, source: size.length === 2 ? 'declared-footprint' : 'declared-size' }
          }
          return { box: null, anchor, position: anchor, size: null, source: 'position-only' }
        }
        rows.push({
          ref: `${source}:${entity.id}`, nativeId: entity.id, name: entity.name || entity.id,
          aliases: [entity.code, entity.area, entity.kind].filter(Boolean),
          featureRef: features.length === 1 ? sceneFeatureRef(features[0]) : undefined,
          kind: entity.type || entity.kind || '业务对象', source, area: entity.area, data: entity,
          live: source === 'operations' || liveBusinessIds.has(entity.id),
          targets,
          spatial,
          visible: () => runtimeVisibility() ? runtimeVisibility().visible : workspace?.isObjectVisible ? workspace.isObjectVisible(entity.id) : nodes.length ? nodes.some(nodeVisible) : entity.visible !== false,
          bounds: () => {
            const extent = spatial()
            if (!extent.box) throw new Error(`对象没有实际几何或声明范围，不能计算取景：${entity.id}`)
            return extent.box
          }
        })
      }
    }
    for (const component of componentsOfType(this.scene, 'InstancedVegetation')) {
      if (!component.getStatus().ready) continue
      for (const tree of component.getInstances()) rows.push({
        ref: `vegetation:${sceneFeatureRef(component)}:${tree.id}`, nativeId: tree.id, name: `树木 ${tree.index + 1}`,
        aliases: [`tree:${tree.index}`, '树', '树木', '树林'],
        kind: '树木', source: 'vegetation', featureRef: sceneFeatureRef(component),
        bounds: () => { const box = component.getBounds(tree.id); return new Box3(new Vector3(...box.min), new Vector3(...box.max)) },
        visible: () => component.getInstance(tree.id).visible,
        targets: [{ key: `vegetation:${component.uuid}:${tree.id}`, get: () => component.getInstance(tree.id).visible, set: visible => component.setInstanceVisible(tree.id, visible) }]
      })
    }
    return rows
  }

  resolve(reference: string) {
    const rows = this.records()
    const exact = rows.filter(item => item.ref === reference)
    return exact.length === 1 ? exact[0] : uniqueReference(rows, reference, item => [item.nativeId, item.name, ...(item.aliases || [])], '场景对象')
  }

  describe(item: IndustrialObject) {
    const extent = item.spatial?.(), box = extent ? extent.box : item.bounds()
    const center = box ? box.getCenter(new Vector3()) : extent!.position, camera = this.scene.camera.instance
    camera.updateMatrixWorld()
    const projected = center.clone().project(camera)
    const frustum = new Frustum().setFromProjectionMatrix(new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    return {
      ref: item.ref, name: item.name, source: item.source, kind: item.kind, area: item.area,
      nativeId: item.nativeId, featureRef: item.featureRef, canonicalEntityId: item.data?.sourceEntityId || item.data?.entityId || item.nativeId,
      position: (extent?.position || center).toArray(), size: extent ? extent.size : box!.getSize(new Vector3()).toArray(), visible: item.visible(),
      ...(extent ? { anchorPosition: extent.anchor?.toArray() ?? null, boundsCenter: box ? center.toArray() : null, boundsSource: extent.source } : {}),
      distance: Math.round(camera.position.distanceTo(center)),
      screen: { x: (projected.x + 1) / 2, y: (1 - projected.y) / 2, inView: box ? frustum.intersectsBox(box) : frustum.containsPoint(center) },
      ...(item.data ? {
        processId: item.data.processId || item.data.targetProcess,
        ...(item.live ? { status: item.data.status || item.data.state, issue: item.data.issue, offline: item.data.offline, metrics: item.data.metrics }
          : { dataSource: item.data.dataSource })
      } : {})
    }
  }

  list(query: Record<string, any> = {}) {
    const offset = query.offset || 0, limit = query.limit || 20, needle = String(query.query || '').trim().toLowerCase()
    const records = this.records().filter(item => (!needle || `${item.ref} ${item.name} ${item.area || ''} ${(item.aliases || []).join(' ')}`.toLowerCase().includes(needle)) &&
      (!query.kind || `${item.kind} ${item.source}`.includes(query.kind)) && (!query.area || item.area?.includes(query.area)))
    const visible = query.inView ? records.filter(item => item.visible() && this.describe(item).screen.inView) : records
    const objects: ReturnType<IndustrialObjectIndex['describe']>[] = []
    const page = () => {
      const nextOffset = offset + objects.length, hasMore = nextOffset < visible.length
      const filters = Object.fromEntries(['query', 'kind', 'area', 'inView'].filter(field => query[field] !== undefined).map(field => [field, query[field]]))
      return { total: visible.length, offset, limit, returned: objects.length, hasMore, nextOffset: hasMore ? nextOffset : null,
        next: hasMore ? { tool: 'list_objects', args: { ...filters, page: 'next' } } : null,
        details: { tool: 'get_object', argument: 'ref' }, objects }
    }
    for (const item of visible.slice(offset, offset + limit)) {
      objects.push(this.describe(item))
      if (industrialReadBytes(page()) <= INDUSTRIAL_READ_BUDGET) continue
      objects.pop()
      if (!objects.length) throw new Error(`对象 ${item.ref} 的单项摘要超过回执预算，请在界面查看该对象的分项详情；未返回截断数据。`)
      break
    }
    return page()
  }

  summary() {
    const records = this.records(), counts: Record<string, number> = {}
    for (const item of records) counts[item.kind] = (counts[item.kind] || 0) + 1
    return { total: records.length, counts, modelMeshes: records.filter(item => item.source === 'model').length, note: '业务对象与模型网格是关联的不同入口；植被近远表示按逻辑树木去重。' }
  }
}
