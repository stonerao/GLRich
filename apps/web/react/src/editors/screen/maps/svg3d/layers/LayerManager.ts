// 图层管理器
import * as THREE from 'three'
import type { LayerInstance, LayerConfig, LayerData } from './types'
import { PointLayer } from './PointLayer'
import { MigrateLayer } from './MigrateLayer'
import { HeatLayer } from './HeatLayer'
import { BarLayer } from './BarLayer'
import type { CoordTransform } from '../core/CoordTransform'
import type { MapParams } from './BaseLayer'
import type { RegionAnchor } from '../regions'
import { layerHovers, type LayerHoverTarget } from './hover'

export class LayerManager {
  private layers: Map<string, LayerInstance> = new Map()
  private layerOrder: string[] = []
  private scene: THREE.Scene | null = null
  private mapGroup: THREE.Group | null = null  // 地图组（已旋转）
  private coordTransform: CoordTransform | null = null
  private mapParams: MapParams | null = null
  private regionAnchors: RegionAnchor[] = []
  private hoverRaycaster = new THREE.Raycaster()
  private hoverPosition = new THREE.Vector2()
  private hovered: LayerHoverTarget | null = null
  private hoverFrame: number | null = null
  private pendingHover: { x: number; y: number; container: HTMLElement; camera: THREE.Camera } | null = null
  onHoverChange?: () => void

  queueHover(event: Pick<MouseEvent, 'clientX' | 'clientY'>, container: HTMLElement, camera: THREE.Camera): void {
    if (!this.layers.size) return
    this.pendingHover = { x: event.clientX, y: event.clientY, container, camera }
    if (this.hoverFrame !== null) return
    this.hoverFrame = requestAnimationFrame(() => {
      this.hoverFrame = null
      const pending = this.pendingHover
      this.pendingHover = null
      if (pending) this.pickHover(pending)
    })
  }

  clearHover(): void {
    if (this.hoverFrame !== null) cancelAnimationFrame(this.hoverFrame)
    this.hoverFrame = null
    this.pendingHover = null
    this.setHovered(null)
  }

  private setHovered(next: LayerHoverTarget | null): void {
    if (next === this.hovered) return
    this.hovered?.setHover(false)
    this.hovered = next
    this.hovered?.setHover(true)
    this.onHoverChange?.()
  }

  private pickHover({ x, y, container, camera }: { x: number; y: number; container: HTMLElement; camera: THREE.Camera }): void {
    const rect = container.getBoundingClientRect()
    if (!rect.width || !rect.height || x < rect.left || x > rect.left + rect.width || y < rect.top || y > rect.top + rect.height) {
      this.clearHover()
      return
    }
    this.hoverPosition.set((x - rect.left) / rect.width * 2 - 1, 1 - (y - rect.top) / rect.height * 2)
    camera.updateWorldMatrix(true, false)
    this.hoverRaycaster.setFromCamera(this.hoverPosition, camera)
    const objects: THREE.Object3D[] = [], candidates = new Map<THREE.Object3D, LayerHoverTarget>(), owners = new Map<THREE.Object3D, LayerInstance>()
    for (const id of [...this.layerOrder].reverse()) {
      const layer = this.layers.get(id)
      if (!layer?.visible || !layer.group.visible) continue
      layer.group.updateWorldMatrix(true, true)
      for (const target of layerHovers(layer)) {
        let visible = true
        for (let current: THREE.Object3D | null = target.object; current; current = current.parent) if (!current.visible) { visible = false; break }
        if (visible) { objects.push(target.object); candidates.set(target.object, target); owners.set(target.object, layer) }
      }
    }
    const hits = this.hoverRaycaster.intersectObjects(objects, false)
    let hit = hits[0]
    if (hit?.object instanceof THREE.Line) {
      const line = hit, tolerance = (this.hoverRaycaster.params.Line?.threshold ?? 1) * 2
      hit = hits.find(item => item.object instanceof THREE.Mesh && owners.get(item.object) === owners.get(line.object) && item.distance - line.distance <= tolerance) || line
    }
    this.setHovered(hit ? candidates.get(hit.object) ?? null : null)
  }

  setRegionAnchors(anchors: RegionAnchor[]): void {
    this.regionAnchors = anchors
    this.layers.forEach(layer => layer.setRegionAnchors(anchors))
  }

  /**
   * 初始化
   */
  init(scene: THREE.Scene, coordTransform?: CoordTransform): void {
    this.scene = scene
    this.coordTransform = coordTransform || null
  }

  /**
   * 设置地图组（保存引用，用于坐标参考）
   */
  setMapGroup(_mapGroup: THREE.Group): void {
    // 不再将图层添加到 mapGroup，而是保持在场景中
    // 图层组自己处理旋转和居中

  }

  /**
   * 设置坐标转换器
   */
  setCoordTransform(coordTransform: CoordTransform): void {
    this.clearHover()
    this.coordTransform = coordTransform
    // 更新所有图层的坐标转换器
    this.layers.forEach(layer => {
      if ('setCoordTransform' in layer) {
        (layer as any).setCoordTransform(coordTransform)
      }
    })
  }

  /**
   * 设置地图参数（用于经纬度转换）
   */
  setMapParams(params: MapParams | null): void {
    this.clearHover()
    this.mapParams = params

    // 更新所有图层的地图参数
    this.layers.forEach(layer => {
      if ('setMapParams' in layer) {
        (layer as any).setMapParams(params)
      }
    })
  }

  /**
   * 添加图层
   */
  addLayer(config: LayerConfig): { id: string; idx: number } | null {
    if (!this.scene && !this.mapGroup) {
      console.error('[LayerManager] 未初始化场景或地图组')
      return null
    }

    // 生成 ID
    if (!config.id) {
      config.id = `layer_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`
    }

    // 检查是否已存在
    if (this.layers.has(config.id)) {
      console.warn('[LayerManager] 图层已存在:', config.id)
      return null
    }

    // 创建图层实例
    let layer: LayerInstance | null = null

    switch (config.layerType) {
      case 'pointMap':
        layer = new PointLayer(config as any, this.coordTransform || undefined)
        break
      case 'migrateMap':
        layer = new MigrateLayer(config as any, this.coordTransform || undefined)
        break
      case 'heatMap':
        layer = new HeatLayer(config as any, this.coordTransform || undefined)
        break
      case 'barMap':
        layer = new BarLayer(config as any, this.coordTransform || undefined)
        break
      default:
        console.error('[LayerManager] 未知图层类型:', (config as any).layerType)
        return null
    }

    // 设置地图参数
    if (this.mapParams && 'setMapParams' in layer) {
      (layer as any).setMapParams(this.mapParams)
    }

    layer.setRegionAnchors(this.regionAnchors)
    // 添加到场景，需要单独旋转
    layer.group.rotation.x = -Math.PI / 2
    layer.visible = config.visible !== false
    layer.group.visible = layer.visible
    if (this.scene) {
      this.scene.add(layer.group)
    }

    this.layers.set(config.id, layer)
    this.layerOrder.push(config.id)
    this.setLayerOrder(this.layerOrder)

    return { id: config.id, idx: this.layerOrder.length - 1 }
  }

  /**
   * 移除图层
   */
  removeLayer(item: string | LayerInstance): boolean {
    const id = typeof item === 'string' ? item : item.id
    const layer = this.layers.get(id)

    if (!layer) {
      // 尝试按名称查找
      for (const [layerId, l] of this.layers) {
        if (l.name === item) {
          return this.removeLayer(layerId)
        }
      }
      return false
    }

    this.clearHover()

    // 从父容器移除
    if (layer.group.parent) {
      layer.group.parent.remove(layer.group)
    }

    // 销毁图层
    layer.dispose()

    // 从管理器移除
    this.layers.delete(id)
    const orderIndex = this.layerOrder.indexOf(id)
    if (orderIndex > -1) {
      this.layerOrder.splice(orderIndex, 1)
    }
    this.setLayerOrder(this.layerOrder)

    return true
  }

  /**
   * 移除所有图层
   */
  removeAll(): void {
    this.clearHover()
    this.layers.forEach(layer => {
      if (layer.group.parent) {
        layer.group.parent.remove(layer.group)
      }
      layer.dispose()
    })
    this.layers.clear()
    this.layerOrder = []
  }

  /**
   * 获取图层
   */
  getLayer(item: string): LayerInstance | null {
    // 先按 ID 查找
    let layer = this.layers.get(item)
    if (layer) return layer

    // 再按名称查找
    for (const l of this.layers.values()) {
      if (l.name === item) return l
    }

    return null
  }

  /**
   * 设置图层数据
   */
  setLayerData(item: string, data: LayerData): boolean {
    const layer = this.getLayer(item)
    if (!layer) return false

    this.clearHover()
    layer.setData(data)
    return true
  }

  /**
   * 设置图层配置
   */
  setLayerConfig(item: string, config: Partial<LayerConfig>): boolean {
    const layer = this.getLayer(item)
    if (!layer) return false

    this.clearHover()
    layer.setConfig(config)
    return true
  }

  /**
   * 设置图层可见性
   */
  setLayerVisible(item: string, visible: boolean): boolean {
    const layer = this.getLayer(item)
    if (!layer) return false

    this.clearHover()
    layer.setVisible(visible)
    return true
  }

  /**
   * 设置图层名称
   */
  setLayerName(item: string, name: string): boolean {
    const layer = this.getLayer(item)
    if (!layer) return false

    layer.name = name
    return true
  }

  /**
   * 设置图层顺序
   */
  setLayerOrder(orderArr: string[]): void {
    // 验证所有 ID 都存在
    const validOrder = orderArr.filter(id => this.layers.has(id))

    // 添加未在列表中的图层
    this.layerOrder.forEach(id => {
      if (!validOrder.includes(id)) {
        validOrder.push(id)
      }
    })

    this.layerOrder = validOrder

    // 更新渲染顺序
    this.layerOrder.forEach((id, index) => {
      const layer = this.layers.get(id)
      if (layer) {
        layer.group.traverse(object => { object.renderOrder = index })
      }
    })
  }

  /**
   * 获取图层顺序
   */
  getLayerOrder(): string[] {
    return [...this.layerOrder]
  }

  /**
   * 获取所有图层
   */
  getAllLayers(): LayerInstance[] {
    return this.layerOrder.map(id => this.layers.get(id)!)
  }

  /**
   * 动画更新
   */
  animate(delta: number): boolean {
    let animating = false
    for (const layer of this.layers.values()) {
      if (layer.group.visible && layer.animate(delta)) animating = true
    }
    return animating
  }

  /**
   * 销毁
   */
  dispose(): void {
    this.removeAll()
    this.scene = null
    this.mapGroup = null
    this.coordTransform = null
  }
}
