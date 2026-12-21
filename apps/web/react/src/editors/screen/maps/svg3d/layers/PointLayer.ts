// 标注点图层
import * as THREE from 'three'
import { parseColorString } from '../core/geometry/materialFactory'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { BaseLayer } from './BaseLayer'
import type { PointLayerConfig } from './types'
import type { CoordTransform } from '../core/CoordTransform'
import { motionAngle, motionDuration } from './motion'
import { addLayerHover } from './hover'
import { valueAppearance } from './value-style'

export class PointLayer extends BaseLayer {
  private pointMeshes: THREE.Mesh[] = []
  private labels: CSS2DObject[] = []
  private animationTime = 0

  constructor(config: PointLayerConfig, coordTransform?: CoordTransform) {
    super(config, coordTransform)
  }

  get pointConfig(): PointLayerConfig {
    return this.config as PointLayerConfig
  }

  /**
   * 更新图层
   */
  protected renderLayer(): void {
    this.clearGroup()
    this.pointMeshes = []
    this.labels = []
    this.animationTime = 0



    if (!this.data || this.dataPoints.length === 0) {

      return
    }

    const cfg = this.pointConfig
    const baseHeight = this.getBaseHeight()
    const appearance = valueAppearance(this.dataPoints, Boolean(this.data.relation.measure?.length), cfg.scalePattern, cfg.renderSetting?.range, .9)

    this.dataPoints.forEach((point, index) => {
      const pointLabels: Array<{ label: CSS2DObject; normal: string; hover: string }> = []
      const size = (cfg.size || 4) * appearance.size(point.value)
      // 创建标注点
      const mesh = this.createPointMesh(point, cfg, baseHeight, size, appearance.color(point.value))
      mesh.userData = { pointIndex: index, pointData: point, restPositionZ: mesh.position.z }
      this.pointMeshes.push(mesh)
      this.innerGroup.add(mesh)  // 添加到 innerGroup



      // 创建标签
      if (cfg.tags?.isShow && point.name) {
        const label = this.createLabel(point, cfg, baseHeight, size)
        label.userData = { pointIndex: index, restPositionZ: label.position.z }
        this.labels.push(label)
        this.innerGroup.add(label)  // 添加到 innerGroup
        pointLabels.push({ label, normal: label.element.style.color, hover: cfg.tags.fontHoverColor || label.element.style.color })
      }

      // 创建数值标签
      if (cfg.valueTags?.isShow && point.value !== null) {
        const valueLabel = this.createValueLabel(point, cfg, baseHeight, size)
        valueLabel.userData = { pointIndex: index, restPositionZ: valueLabel.position.z }
        this.labels.push(valueLabel)
        this.innerGroup.add(valueLabel)  // 添加到 innerGroup
        pointLabels.push({ label: valueLabel, normal: valueLabel.element.style.color, hover: cfg.valueTags.fontHoverColor || valueLabel.element.style.color })
      }
      if (mesh.material instanceof THREE.MeshPhongMaterial) {
        const material = mesh.material, original = material.emissive.clone()
        let intensity = material.emissiveIntensity
        const hover = parseColorString((cfg.type !== 0 && cfg.advanced?.hoverColor) || cfg.hoverColor || cfg.color || '#24d8ff', 1).color
        addLayerHover(this, mesh, active => {
          if (active) { original.copy(material.emissive); intensity = material.emissiveIntensity }
          material.emissive.copy(active ? hover : original)
          material.emissiveIntensity = active ? 0.5 : intensity
          pointLabels.forEach(({ label, normal, hover }) => { label.element.style.color = active ? hover : normal })
        })
      }
    })


  }

  /**
   * 创建标注点网格
   */
  private createPointMesh(point: any, cfg: PointLayerConfig, baseHeight: number, size: number, valueColor?: { color: THREE.Color; opacity: number }): THREE.Mesh {
    const parsed = valueColor || parseColorString((cfg.type !== 0 && cfg.advanced?.color) || cfg.color || '#24d8ff', 0.9), color = parsed.color

    let geometry: THREE.BufferGeometry
    let material: THREE.Material

    if (cfg.type === 0) {
      // 普通模式 - 圆形
      if (cfg.placement === '1') {
        // 立放 - 圆柱
        geometry = new THREE.CylinderGeometry(size / 2, size / 2, size * 2, 16).rotateX(Math.PI / 2)
      } else {
        // 平放 - 圆形
        geometry = new THREE.CircleGeometry(size, 32)
      }
      material = new THREE.MeshPhongMaterial({
        color,
        transparent: true,
        opacity: parsed.opacity,
        side: THREE.DoubleSide
      })
    } else {
      // 高级模式 - 带底座
      geometry = new THREE.ConeGeometry(size / 2, size * 2, 16)
      if (cfg.placement === '1') geometry.rotateX(Math.PI / 2)
      material = new THREE.MeshPhongMaterial({
        ...parsed,
        transparent: true,
      })
    }

    const mesh = new THREE.Mesh(geometry, material)

    // 设置位置
    // point.x, point.y 是原始坐标（未居中），innerGroup.position 会处理居中
    // z 是高度（旋转后变成世界 Y）
    if (cfg.placement === '1') {
      mesh.position.set(point.x, point.y, baseHeight + size)
    } else {
      mesh.position.set(point.x, point.y, baseHeight)
    }

    return mesh
  }

  /**
   * 创建名称标签
   */
  private createLabel(point: any, cfg: PointLayerConfig, baseHeight: number, size: number): CSS2DObject {
    const div = document.createElement('div')
    div.className = 'point-label'
    div.textContent = point.name
    div.style.color = cfg.tags?.fontColor || '#ffff00'
    div.style.fontSize = `${cfg.tags?.fontSize || 12}px`
    div.style.fontWeight = (cfg.tags?.fontWeight === 2) ? 'bold' : 'normal'
    div.style.textShadow = '0 0 3px rgba(0,0,0,0.8)'
    div.style.whiteSpace = 'nowrap'
    div.style.pointerEvents = 'none'

    const label = new CSS2DObject(div)
    label.position.set(point.x, point.y, baseHeight + size * 2 + 5)

    return label
  }

  /**
   * 创建数值标签
   */
  private createValueLabel(point: any, cfg: PointLayerConfig, baseHeight: number, size: number): CSS2DObject {
    const div = document.createElement('div')
    div.className = 'point-value-label'
    div.textContent = String(point.value ?? '')
    div.style.color = cfg.valueTags?.fontColor || 'rgba(255,255,255,1.0)'
    div.style.fontSize = `${cfg.valueTags?.fontSize || 12}px`
    div.style.fontWeight = (cfg.valueTags?.fontWeight === 2) ? 'bold' : 'normal'
    div.style.textShadow = '0 0 3px rgba(0,0,0,0.8)'
    div.style.whiteSpace = 'nowrap'
    div.style.pointerEvents = 'none'

    const label = new CSS2DObject(div)
    const verOffset = cfg.valueTags?.verOffset || 0
    label.position.set(point.x, point.y, baseHeight + size * 2 + 15 + verOffset)

    return label
  }

  /**
   * 动画更新
   */
  override animate(delta: number): boolean {
    const transition = super.animate(delta)
    const dynamic = this.pointConfig.dynamic
    if (!dynamic?.isPlay || !this.pointMeshes.length || (dynamic.type !== 1 && dynamic.type !== 2)) return transition

    const { type, perTime } = dynamic
    const repeat = dynamic.isRepeat !== false
    const duration = motionDuration(perTime)
    if (!repeat && this.animationTime >= duration) return transition
    this.animationTime += delta
    const offsets: number[] = []

    this.pointMeshes.forEach((mesh, index) => {
      const offset = index * 0.2  // 错开动画
      const angle = motionAngle(this.animationTime, perTime, repeat, offset)

      switch (type) {
        case 1: // 旋转
          mesh.rotation.z = angle
          break
        case 2: // 浮动
          const floatZ = Math.sin(angle) * 2
          offsets[index] = floatZ
          mesh.position.z = mesh.userData.restPositionZ + floatZ
          break
      }
    })
    if (type === 2) this.labels.forEach(label => { label.position.z = label.userData.restPositionZ + offsets[label.userData.pointIndex] })
    return repeat || this.animationTime < duration || transition
  }

  /**
   * 高亮点
   */
  highlightPoint(index: number): void {
    if (index < 0 || index >= this.pointMeshes.length) return

    const mesh = this.pointMeshes[index]
    if (mesh.material instanceof THREE.MeshPhongMaterial) {
      mesh.material.emissive = parseColorString(this.pointConfig.hoverColor, 1).color
      mesh.material.emissiveIntensity = 0.5
    }
  }

  /**
   * 清除高亮
   */
  clearHighlight(): void {
    this.pointMeshes.forEach(mesh => {
      if (mesh.material instanceof THREE.MeshPhongMaterial) {
        mesh.material.emissive = new THREE.Color(0x000000)
        mesh.material.emissiveIntensity = 0
      }
    })
  }

  /**
   * 清空图层
   */
  protected clearGroup(): void {
    // 清除标签 DOM
    this.labels.forEach(label => {
      if (label.element.parentNode) {
        label.element.parentNode.removeChild(label.element)
      }
    })
    this.labels = []
    this.pointMeshes = []
    super.clearGroup()
  }
}
