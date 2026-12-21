// 热力图层
import * as THREE from 'three'
import { BaseLayer } from './BaseLayer'
import type { HeatLayerConfig } from './types'
import type { CoordTransform } from '../core/CoordTransform'
import { parseColorString } from '../core/geometry/materialFactory'

export class HeatLayer extends BaseLayer {
  private heatTexture: THREE.CanvasTexture | null = null
  private heatMesh: THREE.Mesh | null = null
  private canvas: HTMLCanvasElement | null = null

  constructor(config: HeatLayerConfig, coordTransform?: CoordTransform) {
    super(config, coordTransform)
  }

  get heatConfig(): HeatLayerConfig {
    return this.config as HeatLayerConfig
  }

  /**
   * 更新图层
   */
  protected renderLayer(): void {
    this.clearGroup()

    if (!this.data || this.dataPoints.length === 0) return

    // 创建热力图 Canvas
    this.createHeatCanvas()

    if (!this.canvas || !this.heatTexture) return

    // 创建平面网格显示热力图
    const cfg = this.heatConfig
    const mapWidth = this.mapParams?.mapWidth || 400
    const mapHeight = this.mapParams?.mapHeight || 400
    const geometry = new THREE.PlaneGeometry(mapWidth, mapHeight)
    const material = new THREE.MeshBasicMaterial({
      map: this.heatTexture,
      transparent: true,
      opacity: cfg.opacity,
      side: THREE.DoubleSide,
      depthWrite: false
    })

    this.heatMesh = new THREE.Mesh(geometry, material)
    const baseHeight = this.getBaseHeight()
    // 热力图平面位置（原始坐标，居中由 innerGroup.position 处理）
    this.heatMesh.position.set(mapWidth / 2, mapHeight / 2, baseHeight)

    this.innerGroup.add(this.heatMesh)
  }

  /**
   * 创建热力图 Canvas
   */
  private createHeatCanvas(): void {
    const cfg = this.heatConfig
    const size = 512

    // 创建 Canvas
    this.canvas = document.createElement('canvas')
    this.canvas.width = size
    this.canvas.height = size
    const ctx = this.canvas.getContext('2d')
    if (!ctx) return

    // 清空画布
    ctx.clearRect(0, 0, size, size)

    // 计算数据范围
    let minValue = Infinity
    let maxValue = -Infinity
    this.dataPoints.forEach(point => {
      if (point.value === null) return
      if (point.value < minValue) minValue = point.value
      if (point.value > maxValue) maxValue = point.value
    })

    if (cfg.minimum !== 'auto') minValue = Number(cfg.minimum)
    if (cfg.maximum !== 'auto') maxValue = Number(cfg.maximum)

    const valueRange = maxValue - minValue || 1
    const mapWidth = this.mapParams?.mapWidth || 400
    const mapHeight = this.mapParams?.mapHeight || 400

    // 绘制热力点
    this.dataPoints.forEach(point => {
      if (point.value === null) return
      // 将坐标映射到 Canvas（point.x, point.y 是原始坐标）
      const canvasX = (point.x / mapWidth) * size
      const canvasY = size - (point.y / mapHeight) * size

      // 计算强度
      const intensity = Math.max(0, Math.min(1, maxValue === minValue ? point.value === 0 ? 0 : 1 : (point.value - minValue) / valueRange))

      // 绘制径向渐变
      const radius = (point.radius ?? cfg.blurRadius) * cfg.scopeRatio
      if (radius === 0) return
      const gradient = ctx.createRadialGradient(canvasX, canvasY, 0, canvasX, canvasY, radius)

      // 根据强度计算颜色
      const color = this.interpolateColor(cfg.mincolor, cfg.maxcolor, intensity)

      gradient.addColorStop(0, color)
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)')

      ctx.fillStyle = gradient
      ctx.fillRect(canvasX - radius, canvasY - radius, radius * 2, radius * 2)
    })

    // 创建纹理
    this.heatTexture = new THREE.CanvasTexture(this.canvas)
    this.heatTexture.needsUpdate = true
  }

  /**
   * 颜色插值
   */
  private interpolateColor(color1: string, color2: string, t: number): string {
    const start = parseColorString(color1, 1), end = parseColorString(color2, 1), alpha = (start.opacity + (end.opacity - start.opacity) * t) * t
    return start.color.clone().lerp(end.color, t).getStyle().replace('rgb(', 'rgba(').replace(')', ', ' + alpha + ')')
  }

  /**
   * 清空图层
   */
  protected clearGroup(): void {
    if (this.heatTexture) {
      this.heatTexture.dispose()
      this.heatTexture = null
    }
    this.heatMesh = null
    this.canvas = null
    super.clearGroup()
  }
}
