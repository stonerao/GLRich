// 交互管理器 - 处理鼠标事件、高亮、下钻等
import * as THREE from 'three'
import type { RegionObject, SceneStyleConfig, ControlsConfig, MapHoverMotion } from './types.js'
import { createRegionHighlight } from './regionHighlight.js'
import { animateCameraTo } from './utils.js'

type RegionHit = { id: string; object: THREE.Object3D }
type Highlight = ReturnType<typeof createRegionHighlight> & { value: number; from: number; target: 0 | 1; startedAt: number; duration: number }

export class InteractionManager {
  private cancelCamera?: () => void
  private raycaster = new THREE.Raycaster()
  private mouse = new THREE.Vector2()
  private focusedRegionId: string | null = null

  // 高亮状态
  private currentHighlightId: string | null = null
  private highlights = new Map<string, Highlight>()
  private hoverMotion: MapHoverMotion = { enterMs: 0, leaveMs: 0 }

  // Raycaster 节流
  private hovered: RegionHit | null = null
  private lastRaycastTime = -Infinity
  private raycastThrottle = 16 // 约 60fps

  // 回调
  public onTooltipShow?: (data: { name: string; value?: number }, position: { x: number; y: number }) => void
  public onTooltipHide?: () => void
  public onHighlightChange?: () => void

  /**
   * 处理鼠标移动 - 带节流
   */
  handleMouseMove(
    event: MouseEvent,
    container: HTMLDivElement,
    camera: THREE.PerspectiveCamera,
    mapGroup: THREE.Group,
    svgMapObj: Record<string, RegionObject>,
    style: SceneStyleConfig,
    liftHeight = 0
  ): string | null {
    // 节流检查
    const now = performance.now()
    if (now - this.lastRaycastTime < this.raycastThrottle) {
      const hit = this.hovered
      if (!hit || this.visibleRegionId(hit.object) === hit.id) return hit?.id ?? null
    }
    this.lastRaycastTime = now

    const rect = container.getBoundingClientRect()
    const hit = this.pickAtRest(event, rect, camera, mapGroup)
    const region = hit && svgMapObj[hit.id]
    if (!hit || !region) {
      this.onTooltipHide?.()
      this.clearHighlight(svgMapObj)
      return null
    }

    this.hovered = hit
    this.onTooltipShow?.({ name: region.data.name || hit.id, value: region.data.value },
      { x: event.clientX - rect.left + 10, y: event.clientY - rect.top + 10 })
    if (style.isHighlight !== false && hit.id !== this.currentHighlightId) this.highlightRegion(hit.id, svgMapObj, style, liftHeight)
    return hit.id
  }

  setHoverMotion(motion: MapHoverMotion): void {
    this.hoverMotion = motion
  }

  highlightRegion(
    regionId: string,
    svgMapObj: Record<string, RegionObject>,
    style: SceneStyleConfig,
    liftHeight = 0
  ): void {
    const region = svgMapObj[regionId]
    if (!region || regionId === this.currentHighlightId) return
    const now = performance.now()
    this.updateHighlight(now)
    const previous = this.currentHighlightId !== null ? this.highlights.get(this.currentHighlightId) : undefined
    if (previous) this.retarget(previous, 0, this.hoverMotion.leaveMs, now)

    let current = this.highlights.get(regionId)
    if (!current) {
      current = { ...createRegionHighlight(region, style, liftHeight), value: 0, from: 0, target: 1, startedAt: now, duration: 0 }
      this.highlights.set(regionId, current)
    }
    this.retarget(current, 1, this.hoverMotion.enterMs, now)
    this.currentHighlightId = regionId
    this.updateHighlight(now)
    this.onHighlightChange?.()
  }

  private retarget(highlight: Highlight, target: 0 | 1, duration: number, now: number): void {
    highlight.from = highlight.value
    highlight.target = target
    highlight.startedAt = now
    highlight.duration = duration * Math.abs(target - highlight.value)
  }

  updateHighlight(now: number): boolean {
    let animating = false
    for (const [id, highlight] of this.highlights) {
      if (highlight.value !== highlight.target) {
        const progress = highlight.duration > 0 ? THREE.MathUtils.clamp((now - highlight.startedAt) / highlight.duration, 0, 1) : 1
        const eased = highlight.target ? 1 - (1 - progress) ** 3 : progress ** 2 * (3 - 2 * progress)
        highlight.value = THREE.MathUtils.lerp(highlight.from, highlight.target, eased)
        highlight.apply(highlight.value)
        if (progress < 1) animating = true
      }
      if (highlight.value === 0 && highlight.target === 0) {
        highlight.restore()
        this.highlights.delete(id)
      }
    }
    return animating
  }

  clearHighlight(_regions?: Record<string, RegionObject>): void {
    this.hovered = null
    this.lastRaycastTime = -Infinity
    if (this.currentHighlightId === null) return
    const now = performance.now()
    this.updateHighlight(now)
    const current = this.highlights.get(this.currentHighlightId)
    if (current) this.retarget(current, 0, this.hoverMotion.leaveMs, now)
    this.currentHighlightId = null
    this.updateHighlight(now)
    this.onHighlightChange?.()
  }

  private pickAtRest(event: MouseEvent, rect: DOMRect, camera: THREE.PerspectiveCamera, mapGroup: THREE.Group): RegionHit | null {
    // 抬升后屏幕投影会偏移。用区块原位判断悬停，避免指针停在边界时反复进入和退出。
    const moved: Array<[THREE.Group, number]> = []
    for (const { mesh, restZ } of this.highlights.values()) {
      if (mesh.position.z === restZ) continue
      moved.push([mesh, mesh.position.z])
      mesh.position.z = restZ
      mesh.updateWorldMatrix(true, true)
    }
    try { return this.pickInBounds(event, rect, camera, mapGroup) }
    finally {
      for (const [mesh, height] of moved) {
        mesh.position.z = height
        mesh.updateWorldMatrix(true, true)
      }
    }
  }

  /**
   * 处理点击事件
   */
  pick(event: MouseEvent, container: HTMLDivElement, camera: THREE.PerspectiveCamera, mapGroup: THREE.Group): string | null {
    return this.pickInBounds(event, container.getBoundingClientRect(), camera, mapGroup)?.id ?? null
  }

  private visibleRegionId(hit: THREE.Object3D): string | null {
    let object: THREE.Object3D | null = hit
    let regionId: unknown
    // Raycaster 仍返回隐藏物体的命中，需检查整条父级可见性。
    while (object?.visible) {
      regionId ??= object.userData.regionId
      object = object.parent
    }
    return !object && regionId != null ? String(regionId) : null
  }

  private pickInBounds(event: MouseEvent, rect: DOMRect, camera: THREE.PerspectiveCamera, mapGroup: THREE.Group): RegionHit | null {
    if (!rect.width || !rect.height) return null
    this.mouse.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1)
    this.raycaster.setFromCamera(this.mouse, camera)
    for (const { object } of this.raycaster.intersectObjects(mapGroup.children, true)) {
      const id = this.visibleRegionId(object)
      if (id !== null) return { id, object }
    }
    return null
  }

  handleClick(event: MouseEvent, container: HTMLDivElement, camera: THREE.PerspectiveCamera, controls: THREE.Object3D | object, mapGroup: THREE.Group, svgMapObj: Record<string, RegionObject>, config: ControlsConfig, picked?: string | null): void {
    if (config.blockMouseDown !== 1 && (config.blockMouseDown !== 2 || event.detail < 2)) return
    const id = picked === undefined ? this.pick(event, container, camera, mapGroup) : picked
    if (this.hovered && this.hovered.id !== id) {
      this.hovered = null
      this.onTooltipHide?.()
    }
    if (id !== null && svgMapObj[id]) this.focusOnRegion(id, camera, controls, mapGroup, svgMapObj)
    else this.restoreAllRegions(camera, controls, mapGroup, svgMapObj, { position: [0, 300, 400], target: [0, 0, 0], fov: 45 })
  }

  /**
   * 聚焦单个区块
   */
  private focusOnRegion(
    regionId: string,
    camera: THREE.PerspectiveCamera,
    controls: any,
    mapGroup: THREE.Group,
    svgMapObj: Record<string, RegionObject>
  ): void {
    this.focusedRegionId = regionId
    const focusedRegion = svgMapObj[regionId]

    // 隐藏其他区块
    Object.keys(svgMapObj).forEach((id) => {
      const region = svgMapObj[id]
      if (region.mesh) region.mesh.visible = id === regionId
      if (region.label) region.label.visible = id === regionId
    })

    // 隐藏阴影层
    if (mapGroup) {
      mapGroup.children.forEach((child, index) => {
        if (index > 0) child.visible = false
      })
    }

    // 调整相机
    if (focusedRegion?.mesh) {
      const box = new THREE.Box3().setFromObject(focusedRegion.mesh)
      const center = box.getCenter(new THREE.Vector3())
      const size = box.getSize(new THREE.Vector3())
      const maxDim = Math.max(size.x, size.y, size.z)

      const targetPosition = new THREE.Vector3(center.x, maxDim * 1.2, center.z + maxDim * 0.5)
      const targetLookAt = new THREE.Vector3(center.x, 0, center.z)

      this.cancelCamera?.()
      this.cancelCamera = animateCameraTo(camera, controls, targetPosition, targetLookAt)
    }
  }

  /**
   * 恢复显示所有区块
   */
  restoreAllRegions(
    camera: THREE.PerspectiveCamera,
    controls: any,
    mapGroup: THREE.Group,
    svgMapObj: Record<string, RegionObject>,
    cameraParams: { position: number[]; target: number[]; fov: number }
  ): void {
    if (!this.focusedRegionId) return
    this.focusedRegionId = null

    // 显示所有区块
    Object.keys(svgMapObj).forEach((id) => {
      const region = svgMapObj[id]
      if (region.mesh) region.mesh.visible = true
      if (region.label) region.label.visible = true
    })

    // 显示阴影层
    if (mapGroup) {
      mapGroup.children.forEach((child) => { child.visible = true })
    }

    // 恢复相机
    const pos = cameraParams.position || [0, 300, 400]
    const target = cameraParams.target || [0, 0, 0]
    this.cancelCamera?.()
    this.cancelCamera = animateCameraTo(
      camera,
      controls,
      new THREE.Vector3(pos[0], pos[1], pos[2]),
      new THREE.Vector3(target[0], target[1], target[2])
    )
  }

  /**
   * 清理
   */
  dispose(): void {
    this.resetVisual()
  }

  resetHighlight(): void {
    if (this.highlights.size > 0) {
      for (const highlight of this.highlights.values()) highlight.restore()
      this.highlights.clear()
      this.onHighlightChange?.()
    }
    this.currentHighlightId = null
    this.hovered = null
    this.lastRaycastTime = -Infinity
  }

  resetVisual(): void {
    this.cancelCamera?.()
    this.cancelCamera = undefined
    this.focusedRegionId = null
    this.resetHighlight()
  }
}
