// 图层基类
import * as THREE from 'three'
import { disposeMapObject } from '../dispose'
import type { LayerInstance, LayerConfig, LayerData, LayerType, DataPoint } from './types'
import type { CoordTransform } from '../core/CoordTransform'
import type { RegionAnchor } from '../regions'
import { clearLayerHovers } from './hover'

// 地图参数接口
export interface MapParams {
  coordinateRange: number[]  // [minLng, maxLat, maxLng, minLat]
  geoJsonScale: number
  mapWidth: number
  mapHeight: number
  mapDepth: number  // 地图厚度
}

export abstract class BaseLayer implements LayerInstance {
  private originalOpacity = new WeakMap<THREE.Material, number>()
  private hoverOpacity = new WeakMap<THREE.Material, number>()
  private visibilityOpacity = 1
  public id: string
  public name: string
  public type: LayerType
  public config: LayerConfig
  public group: THREE.Group  // 外层组（用于旋转）
  public data: LayerData | null = null
  public visible: boolean = true
  public unplacedRows = 0

  protected coordTransform: CoordTransform | null = null
  protected dataPoints: DataPoint[] = []
  protected mapParams: MapParams | null = null
  protected regionAnchors: RegionAnchor[] = []
  protected innerGroup: THREE.Group  // 内层组（用于居中和放置点）

  constructor(config: LayerConfig, coordTransform?: CoordTransform) {
    this.id = config.id
    this.name = config.name
    this.type = config.layerType
    this.config = config

    // 创建双层组结构（与 labelGroup 一致）
    this.group = new THREE.Group()
    this.group.name = `layer_${config.id}`
    this.innerGroup = new THREE.Group()
    this.innerGroup.name = `layer_${config.id}_inner`
    this.group.add(this.innerGroup)

    this.coordTransform = coordTransform || null
  }

  /**
   * 设置坐标转换器
   */
  setCoordTransform(coordTransform: CoordTransform): void {
    this.coordTransform = coordTransform
    if (this.data) {
      this.parseData()
      this.update()
    }
  }

  /**
   * 设置地图参数（用于经纬度转换）
   */
  setMapParams(params: MapParams | null): void {
    this.mapParams = params


    // 更新 innerGroup 的位置（居中偏移）
    this.innerGroup.position.x = params ? -params.mapWidth / 2 : 0
    this.innerGroup.position.y = params ? -params.mapHeight / 2 : 0

    // 如果已有数据，重新解析
    if (this.data) {
      this.parseData()
      this.update()
    }
  }

  /**
   * 设置数据
   */
  setData(data: LayerData): void {
    this.data = data
    this.parseData()
    this.update()
  }

  /**
   * 将经纬度转换为地图本地坐标（原始坐标，不居中）
   * 与 shapeParser.ts 和 MapBuilder.createLabels 完全一致
   */
  protected lngLatToLocal(lng: number, lat: number): { x: number; y: number } | null {
    if (!this.mapParams || this.mapParams.coordinateRange.length !== 4) {
      return null
    }

    const { coordinateRange, geoJsonScale } = this.mapParams
    // coordinateRange: [minLng, maxLat, maxLng, minLat]
    const minLng = coordinateRange[0]
    const maxLat = coordinateRange[1]
    const maxLng = coordinateRange[2]
    const minLat = coordinateRange[3]

    // 验证经纬度范围
    if (lng < minLng || lng > maxLng || lat < minLat || lat > maxLat) {
      console.warn('[BaseLayer] 经纬度超出地图范围:', { lng, lat, minLng, maxLng, minLat, maxLat })
    }

    // 与 shapeParser.ts 完全一致的公式：
    // x = (-lng + maxLng) * scale = (maxLng - lng) * scale
    // y = (-lat + maxLat) * scale = (maxLat - lat) * scale
    const x = (maxLng - lng) * geoJsonScale
    const y = (maxLat - lat) * geoJsonScale



    return { x, y }
  }

  /**
   * 解析数据为数据点
   */
  setRegionAnchors(anchors: RegionAnchor[]): void { this.regionAnchors = anchors }

  protected usesRegionAnchor(longitude?: number, latitude?: number, area?: number | null): boolean {
    return longitude === undefined && latitude === undefined && area !== undefined && area !== null
  }

  protected positionForRow(row: LayerData['fieldCont'][number], longitude?: number, latitude?: number, area?: number | null): { x: number; y: number } | null {
    if (this.usesRegionAnchor(longitude, latitude, area)) {
      const reference = row[area!]?.value, matches = this.regionAnchors.filter(anchor => anchor.references.some(value => Object.is(value, reference)))
      return matches.length === 1 ? { x: matches[0].x - this.innerGroup.position.x, y: matches[0].y - this.innerGroup.position.y } : null
    }
    if (longitude === undefined || latitude === undefined) return null
    const lng = row[longitude]?.originValue, lat = row[latitude]?.originValue
    if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)) return null
    const position = this.coordTransform?.isReady() ? this.coordTransform.lngLatToXY(lng, lat) : this.lngLatToLocal(lng, lat)
    if (position && this.coordTransform?.isReady() && this.mapParams?.coordinateRange.length !== 4) {
      return { x: position.x - this.innerGroup.position.x, y: position.y - this.innerGroup.position.y }
    }
    return position && Number.isFinite(position.x) && Number.isFinite(position.y) ? position : null
  }

  protected offsetPosition(position: { x: number; y: number }, centered: boolean): { x: number; y: number } {
    const offset = this.config.offset, originX = centered ? this.innerGroup.position.x : 0, originY = centered ? this.innerGroup.position.y : 0
    return { x: (position.x + originX) * (offset.xRatio ?? 1) + (offset.xOffset ?? 0) - originX, y: (position.y + originY) * (offset.yRatio ?? 1) + (offset.yOffset ?? 0) - originY }
  }

  protected parseData(): void {
    this.dataPoints = []
    this.unplacedRows = 0
    if (!this.data) return
    const { relation, fieldCont } = this.data
    fieldCont.forEach(row => {
      const position = this.positionForRow(row, relation.longi, relation.lati, relation.area)
      if (!position) { this.unplacedRows++; return }
      const measureIndex = relation.measure?.[0], rawValue = measureIndex === undefined ? this.type === 'barMap' && relation.height !== undefined ? row[relation.height]?.originValue : null : row[measureIndex]?.originValue
      const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null
      if (value === null && this.type !== 'pointMap' && !(this.type === 'barMap' && relation.height !== undefined)) { this.unplacedRows++; return }
      const point: DataPoint = {
        ...position, z: 0, value,
        name: relation.name === undefined ? '' : String(row[relation.name]?.value ?? ''),
        originData: row
      }
      for (const field of ['radius', 'height'] as const) {
        if (relation[field] === undefined || field === 'radius' && this.type !== 'heatMap' || field === 'height' && this.type !== 'barMap') continue
        const mapped = row[relation[field]!]?.originValue
        if (typeof mapped !== 'number' || !Number.isFinite(mapped) || field === 'radius' && mapped < 0) { this.unplacedRows++; return }
        point[field] = mapped
      }
      if (this.config.offset && (this.mapParams?.coordinateRange.length !== 4 || this.usesRegionAnchor(relation.longi, relation.lati, relation.area))) Object.assign(point, this.offsetPosition(point, true))
      this.dataPoints.push(point)
    })
  }

  /**
   * 获取基础高度（点应该放置的 Z 坐标）
   */
  protected getBaseHeight(): number {
    const mapDepth = this.mapParams?.mapDepth ?? 3
    return mapDepth + 0.5
  }

  /**
   * 设置配置
   */
  setConfig(config: Partial<LayerConfig>): void {
    const previousOffset = this.config.offset, offset = config.offset
    this.config = { ...this.config, ...config } as LayerConfig
    this.name = this.config.name
    if (this.data && offset && (['xRatio', 'yRatio', 'xOffset', 'yOffset'] as const).some(key => offset[key] !== previousOffset?.[key])) this.parseData()
    this.update()
  }

  /**
   * 设置可见性（带左右移出移入动画）
   */
  setVisible(visible: boolean): void {
    this.visible = visible
    if (!visible) clearLayerHovers(this)

    // 取消之前的动画
    if (this.visibilityAnimation) {
      cancelAnimationFrame(this.visibilityAnimation)
      this.visibilityAnimation = null
    }

    if (visible) {
      // 显示：从右侧移入
      this.group.visible = true
      const startX = 200  // 起始偏移量
      const duration = 500  // 动画时长（毫秒）
      const startTime = Date.now()

      const animateIn = () => {
        const elapsed = Date.now() - startTime
        const progress = Math.min(elapsed / duration, 1)

        // 使用缓动函数（easeOutCubic）
        const easeProgress = 1 - Math.pow(1 - progress, 3)

        // 更新位置
        this.group.position.x = startX * (1 - easeProgress)

        // 更新透明度
        this.updateGroupOpacity(easeProgress)

        if (progress < 1) {
          this.visibilityAnimation = requestAnimationFrame(animateIn)
        } else {
          this.visibilityAnimation = null
        }
      }

      animateIn()
    } else {
      // 隐藏：向左侧移出
      const startX = this.group.position.x
      const endX = -200  // 结束偏移量
      const duration = 500  // 动画时长（毫秒）
      const startTime = Date.now()

      const animateOut = () => {
        const elapsed = Date.now() - startTime
        const progress = Math.min(elapsed / duration, 1)

        // 使用缓动函数（easeInCubic）
        const easeProgress = Math.pow(progress, 3)

        // 更新位置
        this.group.position.x = startX + (endX - startX) * easeProgress

        // 更新透明度
        this.updateGroupOpacity(1 - easeProgress)

        if (progress < 1) {
          this.visibilityAnimation = requestAnimationFrame(animateOut)
        } else {
          this.group.visible = false
          this.group.position.x = 0  // 重置位置
          this.visibilityAnimation = null
        }
      }

      animateOut()
    }
  }

  /**
   * 更新组内所有材质的透明度
   */
  private updateGroupOpacity(opacity: number): void {
    this.visibilityOpacity = opacity
    this.group.traverse((child) => {
      if (child instanceof THREE.Mesh || child instanceof THREE.Line) {
        const materials = Array.isArray(child.material) ? child.material : [child.material]
        materials.forEach(material => {
          if (material instanceof THREE.Material) {
            material.transparent = true
            if (!this.originalOpacity.has(material)) this.originalOpacity.set(material, material.opacity)
            material.opacity = (this.hoverOpacity.get(material) ?? this.originalOpacity.get(material)!) * opacity
            material.needsUpdate = true
          }
        })
      }
    })
  }

  protected setHoverOpacity(material: THREE.Material, opacity: number | null): void {
    if (opacity === null) this.hoverOpacity.delete(material)
    else {
      const original = this.visibilityOpacity > 0 ? material.opacity / this.visibilityOpacity : this.originalOpacity.get(material) ?? material.opacity
      this.originalOpacity.set(material, original)
      this.hoverOpacity.set(material, opacity)
    }
    material.opacity = (this.hoverOpacity.get(material) ?? this.originalOpacity.get(material) ?? material.opacity) * this.visibilityOpacity
  }

  private visibilityAnimation: number | null = null

  animate(_delta: number): boolean {
    return this.visibilityAnimation !== null
  }

  /**
   * 更新图层并保持图形与标签的叠放顺序
   */
  update(): void {
    this.renderLayer()
    const order = this.group.renderOrder
    this.group.traverse(object => { object.renderOrder = order })
  }

  protected abstract renderLayer(): void

  /**
   * 清空图层内容（清空 innerGroup）
   */
  protected clearGroup(): void {
    clearLayerHovers(this, true)
    disposeMapObject(this.innerGroup, false)
  }

  /**
   * 销毁图层
   */
  dispose(): void {
    // 取消动画
    if (this.visibilityAnimation) {
      cancelAnimationFrame(this.visibilityAnimation)
      this.visibilityAnimation = null
    }

    this.clearGroup()
    this.data = null
    this.dataPoints = []
  }
}
