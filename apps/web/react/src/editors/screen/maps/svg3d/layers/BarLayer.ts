// 柱状图层
import * as THREE from 'three'
import { parseColorString } from '../core/geometry/materialFactory'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import { BaseLayer } from './BaseLayer'
import type { BarLayerConfig } from './types'
import type { CoordTransform } from '../core/CoordTransform'
import { addColorHover } from './hover'

export class BarLayer extends BaseLayer {
  private entryFrame: number | null = null
  private settleEntry?: () => void
  private barMeshes: THREE.Mesh[] = []
  private valueLabels: CSS2DObject[] = []

  constructor(config: BarLayerConfig, coordTransform?: CoordTransform) {
    super(config, coordTransform)
  }

  get barConfig(): BarLayerConfig {
    return this.config as BarLayerConfig
  }

  /**
   * 更新图层
   */
  protected renderLayer(): void {
    this.clearGroup()
    this.barMeshes = []
    this.valueLabels = []

    if (!this.data || this.dataPoints.length === 0) return

    const cfg = this.barConfig
    const baseHeight = this.getBaseHeight()

    // 计算数据范围
    let maxValue = 0
    this.dataPoints.forEach(point => {
      maxValue = Math.max(maxValue, Math.abs(point.height ?? point.value!))
    })
    if (maxValue <= 0) maxValue = 1

    this.dataPoints.forEach((point, index) => {
      // 计算柱子高度
      const heightRatio = (point.height ?? point.value!) / maxValue
      const height = heightRatio * cfg.barMaxHeight

      // 创建柱子
      const bar = this.createBar(point, height, cfg, baseHeight)
      bar.userData = { barIndex: index, barData: point, restPositionZ: bar.position.z }
      this.barMeshes.push(bar)
      this.innerGroup.add(bar)
      if (bar.material instanceof THREE.MeshPhongMaterial) {
        const material = bar.material
        addColorHover(this, bar, material, cfg.barHoverColor || cfg.barColor || '#24d8ff', opacity => this.setHoverOpacity(material, opacity))
      }

      // 创建数值标签
      if (cfg.showValue) {
        const label = this.createValueLabel(point, height, cfg, baseHeight)
        this.valueLabels.push(label)
        this.innerGroup.add(label)
      }
    })
  }

  /**
   * 创建柱子
   */
  private createBar(point: any, height: number, cfg: BarLayerConfig, baseHeight: number): THREE.Mesh {
    const geometry = new THREE.BoxGeometry(cfg.barWidth, cfg.barWidth, Math.abs(height))
    const material = new THREE.MeshPhongMaterial({
      ...parseColorString(cfg.barColor, 0.9),
      transparent: true,
    })

    const mesh = new THREE.Mesh(geometry, material)
    mesh.position.set(point.x, point.y, baseHeight + height / 2)

    return mesh
  }

  /**
   * 创建数值标签
   */
  private createValueLabel(point: any, height: number, cfg: BarLayerConfig, baseHeight: number): CSS2DObject {
    const div = document.createElement('div')
    div.className = 'bar-value-label'
    div.textContent = point.value === null ? '—' : String(point.value)
    div.style.color = cfg.valueColor
    div.style.fontSize = `${cfg.valueFontSize}px`
    div.style.textShadow = '0 0 3px rgba(0,0,0,0.8)'
    div.style.whiteSpace = 'nowrap'
    div.style.pointerEvents = 'none'

    const label = new CSS2DObject(div)
    label.position.set(point.x, point.y, baseHeight + height + 5)

    return label
  }

  /**
   * 高亮柱子
   */
  highlightBar(index: number): void {
    if (index < 0 || index >= this.barMeshes.length) return

    const mesh = this.barMeshes[index]
    if (mesh.material instanceof THREE.MeshPhongMaterial) {
      const parsed = parseColorString(this.barConfig.barHoverColor, 0.9)
      mesh.material.color = parsed.color
      mesh.material.opacity = parsed.opacity
    }
  }

  /**
   * 清除高亮
   */
  clearHighlight(): void {
    this.barMeshes.forEach(mesh => {
      if (mesh.material instanceof THREE.MeshPhongMaterial) {
        const parsed = parseColorString(this.barConfig.barColor, 0.9)
        mesh.material.color = parsed.color
        mesh.material.opacity = parsed.opacity
      }
    })
  }

  /**
   * 入场动画
   */
  playEntryAnimation(duration: number = 1000): Promise<void> {
    this.cancelEntryAnimation()
    return new Promise((resolve) => {
      this.settleEntry = resolve
      const startTime = Date.now()
      const originalOffsets: number[] = []
      const mapDepth = this.mapParams?.mapDepth ?? 3
      const baseHeight = mapDepth + 0.5

      // 记录柱体中心相对基准面的方向与距离，重播时也能恢复原位置。
      this.barMeshes.forEach((mesh, index) => {
        originalOffsets[index] = mesh.userData.restPositionZ - baseHeight
        mesh.scale.z = 0.01
        mesh.position.z = baseHeight + originalOffsets[index] * mesh.scale.z
      })

      const animate = () => {
        const elapsed = Date.now() - startTime
        const progress = Math.min(elapsed / duration, 1)
        const easeProgress = 1 - Math.pow(1 - progress, 3)

        this.barMeshes.forEach((mesh, index) => {
          mesh.scale.z = 0.01 + (1 - 0.01) * easeProgress
          mesh.position.z = baseHeight + originalOffsets[index] * mesh.scale.z
        })

        if (progress < 1) {
          this.entryFrame = requestAnimationFrame(animate)
        } else {
          this.entryFrame = null
          this.settleEntry = undefined
          resolve()
        }
      }

      this.entryFrame = requestAnimationFrame(animate)
    })
  }

  override animate(delta: number): boolean {
    return this.entryFrame !== null || super.animate(delta)
  }

  private cancelEntryAnimation(): void {
    if (this.entryFrame !== null) cancelAnimationFrame(this.entryFrame)
    this.entryFrame = null
    this.settleEntry?.()
    this.settleEntry = undefined
  }

  /**
   * 清空图层
   */
  protected clearGroup(): void {
    this.cancelEntryAnimation()
    this.valueLabels.forEach(label => {
      if (label.element.parentNode) {
        label.element.parentNode.removeChild(label.element)
      }
    })
    this.valueLabels = []
    this.barMeshes = []
    super.clearGroup()
  }
}
