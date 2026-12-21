// 动画管理器 - 入场动画、轮播、外边框动效
import * as THREE from 'three'
import type { RegionObject } from './types.js'

export interface AnimationConfig {
  // 入场动画
  entryType: string  // 0-无, 1-缩放, 2-翻滚, 3-拉伸
  entrySpeed: number
  // 轮播
  carousel: boolean
  carouselTime: number
  // 外边框动画
  outlineAnimType: string  // 0-无, 1-扩散, 2-波纹, 3-扫描
  outlineAnimSpeed: number
  outlineAnimColor: string
}

export class AnimationManager {
  private frames = new Set<number>()
  private cancelEntry?: () => void

  private frame(callback: FrameRequestCallback): number {
    const id = requestAnimationFrame(time => { this.frames.delete(id); callback(time) })
    this.frames.add(id)
    return id
  }
  get animating(): boolean { return this.frames.size > 0 }

  stopEntryAnimation(): void { this.cancelEntry?.() }

  private carouselTimer: number | null = null
  private carouselIndex = 0
  private animationCallbacks: Array<(delta: number) => void> = []
  private lastTime = 0

  // 回调
  public onCarousel?: (regionId: string, regionName: string) => void
  public onEntryComplete?: () => void

  /**
   * 播放入场动画
   */
  playEntryAnimation(
    mapGroup: THREE.Group,
    type: string,
    duration: number = 1000
  ): Promise<void> {
    this.cancelEntry?.()
    return new Promise((resolve) => {
      if (type === '0' || !mapGroup) {
        resolve()
        return
      }

      const startTime = Date.now()

      // 保存初始状态
      const initialScale = mapGroup.scale.clone()
      const initialRotation = mapGroup.rotation.clone()
      const initialPosition = mapGroup.position.clone()
      let entryFrame: number | undefined
      const cancelEntry = () => {
        if (entryFrame !== undefined) {
          cancelAnimationFrame(entryFrame)
          this.frames.delete(entryFrame)
        }
        mapGroup.scale.copy(initialScale)
        mapGroup.rotation.copy(initialRotation)
        mapGroup.position.copy(initialPosition)
        if (this.cancelEntry === cancelEntry) this.cancelEntry = undefined
        resolve()
      }
      this.cancelEntry = cancelEntry

      // 设置初始动画状态
      switch (type) {
        case '1': // 缩放
          mapGroup.scale.set(0.01, 0.01, 0.01)
          break
        case '2': // 翻滚
          mapGroup.rotation.x = -Math.PI
          mapGroup.scale.set(0.5, 0.5, 0.5)
          break
        case '3': // 拉伸
          mapGroup.scale.set(1, 0.01, 1)
          break
      }

      const animate = () => {
        const elapsed = Date.now() - startTime
        const progress = Math.min(elapsed / duration, 1)
        const easeProgress = this.easeOutCubic(progress)

        switch (type) {
          case '1': // 缩放
            mapGroup.scale.lerpVectors(
              new THREE.Vector3(0.01, 0.01, 0.01),
              initialScale,
              easeProgress
            )
            break
          case '2': // 翻滚
            mapGroup.rotation.x = -Math.PI + (initialRotation.x + Math.PI) * easeProgress
            mapGroup.scale.lerpVectors(
              new THREE.Vector3(0.5, 0.5, 0.5),
              initialScale,
              easeProgress
            )
            break
          case '3': // 拉伸
            mapGroup.scale.y = 0.01 + (initialScale.y - 0.01) * easeProgress
            break
        }

        if (progress < 1) {
          entryFrame = this.frame(animate)
        } else {
          // 恢复到初始状态
          mapGroup.scale.copy(initialScale)
          mapGroup.rotation.copy(initialRotation)
          mapGroup.position.copy(initialPosition)
          this.cancelEntry = undefined
          if (this.onEntryComplete) this.onEntryComplete()
          resolve()
        }
      }

      entryFrame = this.frame(animate)
    })
  }

  /**
   * 开始轮播
   */
  startCarousel(
    svgMapObj: Record<string, RegionObject>,
    interval: number = 3000
  ): void {
    this.stopCarousel()

    const regionIds = Object.keys(svgMapObj).filter(id => !svgMapObj[id].data.isBorder)
    if (regionIds.length === 0) return

    this.carouselIndex = 0

    const doCarousel = () => {
      const regionId = regionIds[this.carouselIndex]
      const region = svgMapObj[regionId]

      if (this.onCarousel && region) {
        this.onCarousel(regionId, region.data.name)
      }

      this.carouselIndex = (this.carouselIndex + 1) % regionIds.length
    }

    // 立即执行一次
    doCarousel()

    // 设置定时器
    this.carouselTimer = window.setInterval(doCarousel, interval)
  }

  /**
   * 停止轮播
   */
  stopCarousel(): void {
    if (this.carouselTimer !== null) {
      clearInterval(this.carouselTimer)
      this.carouselTimer = null
    }
  }

  /**
   * 暂停/恢复轮播
   */
  pauseCarousel(pause: boolean): void {
    // 简单实现：暂停时停止，恢复时需要重新调用 startCarousel
    if (pause) {
      this.stopCarousel()
    }
  }

  /**
   * 悬停升起动画
   */
  playHoverRaise(
    regionMesh: THREE.Group,
    raiseHeight: number,
    duration: number = 200
  ): void {
    if (!regionMesh || raiseHeight <= 0) return

    const startY = regionMesh.position.y
    const targetY = startY + raiseHeight
    const startTime = Date.now()

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)
      const easeProgress = this.easeOutCubic(progress)

      regionMesh.position.y = startY + (targetY - startY) * easeProgress

      if (progress < 1) {
        this.frame(animate)
      }
    }

    this.frame(animate)
  }

  /**
   * 悬停降落动画
   */
  playHoverLower(
    regionMesh: THREE.Group,
    originalY: number,
    duration: number = 200
  ): void {
    if (!regionMesh) return

    const startY = regionMesh.position.y
    const startTime = Date.now()

    const animate = () => {
      const elapsed = Date.now() - startTime
      const progress = Math.min(elapsed / duration, 1)
      const easeProgress = this.easeOutCubic(progress)

      regionMesh.position.y = startY + (originalY - startY) * easeProgress

      if (progress < 1) {
        this.frame(animate)
      }
    }

    this.frame(animate)
  }

  /**
   * 添加动画回调
   */
  addAnimationCallback(callback: (delta: number) => void): void {
    this.animationCallbacks.push(callback)
  }

  /**
   * 移除动画回调
   */
  removeAnimationCallback(callback: (delta: number) => void): void {
    const index = this.animationCallbacks.indexOf(callback)
    if (index > -1) {
      this.animationCallbacks.splice(index, 1)
    }
  }

  /**
   * 更新动画（在渲染循环中调用）
   */
  update(): void {
    const now = Date.now()
    const delta = this.lastTime ? (now - this.lastTime) / 1000 : 0
    this.lastTime = now

    this.animationCallbacks.forEach(callback => callback(delta))
  }

  /**
   * 缓动函数
   */
  private easeOutCubic(t: number): number {
    return 1 - Math.pow(1 - t, 3)
  }

  /**
   * 销毁
   */
  dispose(): void {
    for (const frame of this.frames) cancelAnimationFrame(frame)
    this.frames.clear()
    this.cancelEntry?.()
    this.cancelEntry = undefined
    this.onCarousel = undefined
    this.onEntryComplete = undefined
    this.stopCarousel()
    this.animationCallbacks = []
  }
}
