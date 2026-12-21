// 迁徙图层 - 飞线效果
import * as THREE from 'three'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { parseColorString } from '../core/geometry/materialFactory'
import { BaseLayer } from './BaseLayer'
import type { MigrateLayerConfig } from './types'
import type { CoordTransform } from '../core/CoordTransform'
import { motionAngle, motionDuration } from './motion'
import { addColorHover } from './hover'
import { valueAppearance } from './value-style'

interface MigrateLine {
  startPoint: THREE.Vector3
  endPoint: THREE.Vector3
  controlPoint: THREE.Vector3
  curve: THREE.QuadraticBezierCurve3
  lineMesh: THREE.Line
  flyPoint: THREE.Mesh
  progress: number
}

export class MigrateLayer extends BaseLayer {
  private migrateLines: MigrateLine[] = []
  private markerMeshes: Array<{ mesh: THREE.Mesh; config: MigrateLayerConfig['startPoint']; label: CSS2DObject | null }> = []
  private animationTime = 0
  constructor(config: MigrateLayerConfig, coordTransform?: CoordTransform) {
    super(config, coordTransform)
  }

  get migrateConfig(): MigrateLayerConfig {
    return this.config as MigrateLayerConfig
  }

  /**
   * 解析迁徙数据
   */
  protected parseData(): void {
    this.dataPoints = []
    this.unplacedRows = 0
    if (!this.data) return
    const { relation, fieldCont } = this.data
    fieldCont.forEach(row => {
      const start = this.positionForRow(row, relation.longi, relation.lati, relation.area), end = this.positionForRow(row, relation.destLongi, relation.destLati, relation.destArea)
      if (!start || !end) { this.unplacedRows++; return }
      const geographic = this.mapParams?.coordinateRange.length === 4
      const { x: startX, y: startY } = this.offsetPosition(start, !geographic || this.usesRegionAnchor(relation.longi, relation.lati, relation.area))
      const { x: endX, y: endY } = this.offsetPosition(end, !geographic || this.usesRegionAnchor(relation.destLongi, relation.destLati, relation.destArea))
      const name = relation.name === undefined ? '' : String(row[relation.name]?.value ?? '')
      const destName = relation.destName === undefined ? '' : String(row[relation.destName]?.value ?? '')
      const measure = relation.measure?.[0], rawValue = measure === undefined ? null : row[measure]?.originValue
      const value = typeof rawValue === 'number' && Number.isFinite(rawValue) ? rawValue : null
      this.dataPoints.push({ x: startX, y: startY, z: 0, name, value, originData: { startX, startY, endX, endY, destName, row } })
    })
  }

  /**
   * 更新图层
   */
  protected renderLayer(): void {
    this.clearGroup()
    this.migrateLines = []
    this.animationTime = 0

    if (!this.data || this.dataPoints.length === 0) return

    const cfg = this.migrateConfig
    const baseHeight = this.getBaseHeight()
    const appearance = valueAppearance(this.dataPoints, Boolean(this.data.relation.measure?.length), cfg.scalePattern, cfg.renderSetting?.range, .8)

    this.dataPoints.forEach((point) => {
      const { startX, startY, endX, endY, destName } = point.originData
      const factor = appearance.size(point.value), startStyle = { ...cfg.startPoint, size: cfg.startPoint.size * factor }, endStyle = { ...cfg.endPoint, size: cfg.endPoint.size * factor }

      // 创建迁徙线 - 坐标系：x, y 是平面坐标，z 是高度
      const migrateLine = this.createMigrateLine(
        new THREE.Vector3(startX, startY, baseHeight),
        new THREE.Vector3(endX, endY, baseHeight),
        cfg,
        appearance.color(point.value)
      )

      this.migrateLines.push(migrateLine)
      this.innerGroup.add(migrateLine.lineMesh)
      if (migrateLine.lineMesh.material instanceof THREE.LineBasicMaterial) {
        const material = migrateLine.lineMesh.material
        addColorHover(this, migrateLine.lineMesh, material, cfg.migLine.hoverColor || cfg.migLine.color || '#24d8ff', opacity => this.setHoverOpacity(material, opacity))
      }

      this.innerGroup.add(migrateLine.flyPoint)

      // 创建起点标记
      const startMarker = this.createPointMarker(
        new THREE.Vector3(startX, startY, baseHeight),
        startStyle
      )
      const startLabel = this.createPointLabel(point.name, startMarker.position, startStyle)
      this.innerGroup.add(startMarker)
      if (startLabel) this.innerGroup.add(startLabel)
      this.markerMeshes.push({ mesh: startMarker, config: startStyle, label: startLabel })
      this.bindMarkerHover(startMarker, startLabel, startStyle)

      // 创建终点标记
      const endMarker = this.createPointMarker(
        new THREE.Vector3(endX, endY, baseHeight),
        endStyle
      )
      const endLabel = this.createPointLabel(destName, endMarker.position, endStyle)
      this.innerGroup.add(endMarker)
      if (endLabel) this.innerGroup.add(endLabel)
      this.markerMeshes.push({ mesh: endMarker, config: endStyle, label: endLabel })
      this.bindMarkerHover(endMarker, endLabel, endStyle)
    })
  }

  /**
   * 创建迁徙线
   */
  private createMigrateLine(
    start: THREE.Vector3,
    end: THREE.Vector3,
    cfg: MigrateLayerConfig,
    valueColor?: { color: THREE.Color; opacity: number }
  ): MigrateLine {
    // 计算控制点（抛物线高度）- z 是高度方向
    const midX = (start.x + end.x) / 2
    const midY = (start.y + end.y) / 2
    const distance = start.distanceTo(end)
    const heightRatio = parseFloat(cfg.migLine.heightRatio) || 0.5
    const height = distance * heightRatio
    const angleRatio = parseFloat(cfg.migLine.angleRatio)
    // 0.4 保留原来的直线投影，其他值向路径两侧偏转。
    const bend = Number.isFinite(angleRatio) ? angleRatio - 0.4 : 0

    const controlPoint = new THREE.Vector3(midX - (end.y - start.y) * bend, midY + (end.x - start.x) * bend, start.z + height)

    // 创建贝塞尔曲线
    const curve = new THREE.QuadraticBezierCurve3(start, controlPoint, end)
    const points = curve.getPoints(50)

    // 创建线条
    const geometry = new THREE.BufferGeometry().setFromPoints(points)
    const materialOptions = {
      ...(valueColor || parseColorString(cfg.migLine.color, 0.8)),
      transparent: true
    }
    const material = cfg.migLine.style === 0
      ? new THREE.LineDashedMaterial({ ...materialOptions, dashSize: 3, gapSize: 2 })
      : new THREE.LineBasicMaterial(materialOptions)

    const lineMesh = new THREE.Line(geometry, material)
    if (cfg.migLine.style === 0) lineMesh.computeLineDistances()

    // 创建飞行点
    const pointGeometry = new THREE.SphereGeometry(cfg.migLine.point.size / 2, 8, 8)
    const pointMaterial = new THREE.MeshBasicMaterial({
      ...parseColorString(cfg.migLine.point.color, 0.9),
      transparent: true
    })
    const flyPoint = new THREE.Mesh(pointGeometry, pointMaterial)
    flyPoint.position.copy(start)

    return {
      startPoint: start,
      endPoint: end,
      controlPoint,
      curve,
      lineMesh,
      flyPoint,
      progress: cfg.migLine.dynamic.isRepeat !== false ? Math.random() : 0
    }
  }

  /**
   * 创建点标记
   */
  private createPointMarker(
    position: THREE.Vector3,
    config: MigrateLayerConfig['startPoint']
  ): THREE.Mesh {
    const geometry = new THREE.CircleGeometry(config.size, 16)
    if (String(config.placement) === '1') geometry.rotateX(Math.PI / 2)
    const material = new THREE.MeshBasicMaterial({
      ...parseColorString(config.color, 0.8),
      transparent: true,
      side: THREE.DoubleSide
    })

    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.copy(position)
    mesh.userData.restPositionZ = position.z
    // 图层组已旋转，圆形标记在 XY 平面上，不需要额外旋转

    return mesh
  }

  private createPointLabel(name: string, position: THREE.Vector3, config: MigrateLayerConfig['startPoint']): CSS2DObject | null {
    if (!config.tags?.isShow || !name) return null
    const element = document.createElement('div')
    element.className = 'migrate-point-label'
    element.textContent = name
    element.style.color = config.tags.fontColor || '#ffff00'
    element.style.fontSize = String(config.tags.fontSize || 12) + 'px'
    element.style.textShadow = '0 0 3px rgba(0,0,0,0.8)'
    element.style.whiteSpace = 'nowrap'
    element.style.pointerEvents = 'none'
    const label = new CSS2DObject(element)
    label.position.set(position.x, position.y, position.z + config.size + 5)
    label.userData.restPositionZ = label.position.z
    return label
  }

  private bindMarkerHover(marker: THREE.Mesh, label: CSS2DObject | null, config: MigrateLayerConfig['startPoint']): void {
    if (!(marker.material instanceof THREE.MeshBasicMaterial)) return
    const material = marker.material, normal = label?.element.style.color || ''
    addColorHover(this, marker, material, config.hoverColor || config.color || '#24d8ff', opacity => this.setHoverOpacity(material, opacity),
      active => { if (label) label.element.style.color = active ? config.tags?.fontHoverColor || normal : normal })
  }

  /**
   * 动画更新
   */
  override animate(delta: number): boolean {
    let animating = super.animate(delta)
    if (!this.migrateLines.length) return animating
    const { perTime, isRepeat } = this.migrateConfig.migLine.dynamic
    const previousTime = this.animationTime
    this.animationTime += delta
    const duration = motionDuration(perTime)
    const repeat = isRepeat !== false

    for (const line of this.migrateLines) {
      if (!repeat && line.progress >= 1) continue
      const progress = line.progress + delta / duration
      line.progress = repeat ? progress % 1 : Math.min(progress, 1)
      line.curve.getPoint(line.progress, line.flyPoint.position)
      if (repeat || line.progress < 1) animating = true
    }
    this.markerMeshes.forEach(({ mesh, config, label }, index) => {
      const dynamic = config.dynamic
      if (!dynamic?.isPlay || (dynamic.type !== 1 && dynamic.type !== 2)) return
      const period = motionDuration(dynamic.perTime)
      const repeats = dynamic.isRepeat !== false
      if (!repeats && previousTime >= period) return
      const angle = motionAngle(this.animationTime, period, repeats, index * 0.2)
      if (dynamic.type === 1) mesh.rotation.z = angle
      else {
        const offset = Math.sin(angle) * 2
        mesh.position.z = mesh.userData.restPositionZ + offset
        if (label) label.position.z = label.userData.restPositionZ + offset
      }
      if (repeats || this.animationTime < period) animating = true
    })
    return animating
  }

  /**
   * 清空图层
   */
  protected clearGroup(): void {
    this.migrateLines = []
    this.markerMeshes = []
    super.clearGroup()
  }
}
