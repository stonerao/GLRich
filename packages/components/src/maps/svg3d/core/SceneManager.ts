// Three.js 场景管理器
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { CSS2DRenderer } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { CameraParams, ControlsConfig } from './types.js'
import { disposeMeshGroup } from './utils.js'

export class SceneManager {
  private active = true
  private paused = false
  private renderOnDemand = false
  public onFrame?: (time: number) => void
  public scene: THREE.Scene | null = null
  public camera: THREE.PerspectiveCamera | null = null
  public renderer: THREE.WebGLRenderer | null = null
  public labelRenderer: CSS2DRenderer | null = null
  public controls: OrbitControls | null = null
  public mapGroup: THREE.Group | null = null
  public labelGroup: THREE.Group | null = null

  private animationFrameId: number | null = null
  private container: HTMLDivElement | null = null

  // 视锥体剔除 - 暂时禁用，需要进一步调试
  private frustum = new THREE.Frustum()
  private frustumMatrix = new THREE.Matrix4()
  private boundingBoxCache = new Map<string, THREE.Box3>()
  private frustumCullingEnabled = false // 暂时禁用
  private lastCameraPosition = new THREE.Vector3()
  private lastCameraRotation = new THREE.Euler()
  private cullingThreshold = 0.01 // 相机移动阈值，超过才重新计算剔除

  /**
   * 初始化场景
   */
  init(
    container: HTMLDivElement,
    canvas: HTMLCanvasElement,
    cameraParams: CameraParams,
    rendererOptions: { antialias?: boolean; renderOnDemand?: boolean } = {}
  ): void {
    this.container = container
    this.renderOnDemand = rendererOptions.renderOnDemand === true

    // 确保有有效尺寸，如果没有则使用默认值
    let width = container.clientWidth
    let height = container.clientHeight
    if (width === 0 || height === 0) {
      console.warn('[SceneManager] 容器尺寸为0，使用默认尺寸')
      width = width || 800
      height = height || 600
    }

    // 场景
    this.scene = new THREE.Scene()
    this.scene.background = null

    // 相机 - 优化远近裁剪面
    this.camera = new THREE.PerspectiveCamera(
      cameraParams.fov || 45,
      width / height,
      0.1,
      10000
    )
    const pos = cameraParams.position || [0, 300, 400]
    this.camera.position.set(pos[0], pos[1], pos[2])

    // 渲染器 - 性能优化配置
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: rendererOptions.antialias ?? false,
      alpha: true,
      powerPreference: 'high-performance', // 使用高性能 GPU
      stencil: false, // 不需要模板缓冲
      depth: true
    })
    this.renderer.setSize(width, height)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)) // 限制像素比

    // 控制器
    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.05
    const target = cameraParams.target || [0, 0, 0]
    this.controls.target.set(target[0], target[1], target[2])
    this.controls.update()
    if (this.renderOnDemand) {
      this.controls.addEventListener('change', this.requestRender)
      this.controls.addEventListener('end', this.requestRender)
    }

    // 灯光 - 简化灯光设置
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.7)
    this.scene.add(ambientLight)
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6)
    directionalLight.position.set(100, 200, 100)
    this.scene.add(directionalLight)

    // 地图组
    this.mapGroup = new THREE.Group()
    this.scene.add(this.mapGroup)

    // 标签渲染器
    this.labelRenderer = new CSS2DRenderer()
    this.labelRenderer.setSize(width, height)
    this.labelRenderer.domElement.style.position = 'absolute'
    this.labelRenderer.domElement.style.top = '0'
    this.labelRenderer.domElement.style.left = '0'
    this.labelRenderer.domElement.style.pointerEvents = 'none'
    this.labelRenderer.domElement.style.zIndex = '10'
    this.labelRenderer.domElement.style.containerType = 'size'
    container.appendChild(this.labelRenderer.domElement)

    // 标签组
    this.labelGroup = new THREE.Group()
    this.scene.add(this.labelGroup)

    this.requestRender()
  }

  requestRender = (): void => {
    if (!this.active || this.paused || this.animationFrameId !== null) return
    this.animationFrameId = requestAnimationFrame(this.animate)
  }

  private animate = (time: number): void => {
    this.animationFrameId = null
    if (!this.active || this.paused) return
    this.onFrame?.(time)
    this.controls?.update()

    // 执行视锥体剔除
    if (this.frustumCullingEnabled && this.camera && this.mapGroup) {
      this.performFrustumCulling()
    }

    if (this.renderer && this.scene && this.camera) {
      this.renderer.render(this.scene, this.camera)
    }
    if (this.labelRenderer && this.scene && this.camera) {
      this.labelRenderer.render(this.scene, this.camera)
    }
    if (!this.renderOnDemand) this.requestRender()
  }

  /**
   * 执行视锥体剔除
   */
  private performFrustumCulling(): void {
    if (!this.camera || !this.mapGroup) return

    // 如果地图组没有子元素，跳过
    if (this.mapGroup.children.length === 0) return

    // 检查相机是否移动了足够距离
    const cameraMoved = this.lastCameraPosition.distanceTo(this.camera.position) > this.cullingThreshold ||
      Math.abs(this.lastCameraRotation.x - this.camera.rotation.x) > 0.01 ||
      Math.abs(this.lastCameraRotation.y - this.camera.rotation.y) > 0.01

    if (!cameraMoved) return

    // 更新相机位置记录
    this.lastCameraPosition.copy(this.camera.position)
    this.lastCameraRotation.copy(this.camera.rotation)

    // 更新视锥体
    this.camera.updateMatrixWorld()
    this.frustumMatrix.multiplyMatrices(
      this.camera.projectionMatrix,
      this.camera.matrixWorldInverse
    )
    this.frustum.setFromProjectionMatrix(this.frustumMatrix)

    // 遍历地图组的第一层子元素（innerGroup）
    this.mapGroup.children.forEach(child => {
      if (child instanceof THREE.Group) {
        // 遍历区块组
        child.children.forEach(regionGroup => {
          if (regionGroup instanceof THREE.Group) {
            this.cullObject(regionGroup)
          }
        })
      }
    })

    // 同步标签可见性
    this.syncLabelVisibility()
  }

  /**
   * 剔除单个对象
   */
  private cullObject(obj: THREE.Group): void {
    const regionId = obj.children[0]?.userData?.regionId
    if (!regionId) return

    // 获取或计算包围盒（每次都重新计算，因为地图可能重建）
    let box = this.boundingBoxCache.get(regionId)
    if (!box) {
      box = new THREE.Box3().setFromObject(obj)
      // 只有有效的包围盒才缓存
      if (!box.isEmpty()) {
        this.boundingBoxCache.set(regionId, box)
      }
    }

    // 如果包围盒无效，默认显示
    if (!box || box.isEmpty()) {
      obj.visible = true
      return
    }

    // 检查是否在视锥体内
    const isVisible = this.frustum.intersectsBox(box)
    obj.visible = isVisible
  }

  /**
   * 同步标签可见性
   */
  private syncLabelVisibility(): void {
    if (!this.labelGroup || !this.mapGroup) return

    // 获取所有区块的可见性状态
    const visibilityMap = new Map<string, boolean>()

    this.mapGroup.children.forEach(child => {
      if (child instanceof THREE.Group) {
        child.children.forEach(regionGroup => {
          if (regionGroup instanceof THREE.Group && regionGroup.children[0]?.userData?.regionId) {
            visibilityMap.set(regionGroup.children[0].userData.regionId, regionGroup.visible)
          }
        })
      }
    })

    // 同步标签可见性
    this.labelGroup.traverse(obj => {
      if (obj.userData?.regionId) {
        const isVisible = visibilityMap.get(obj.userData.regionId)
        if (isVisible !== undefined) {
          obj.visible = isVisible
        }
      }
    })
  }

  /**
   * 启用/禁用视锥体剔除
   */
  setFrustumCulling(enabled: boolean): void {
    this.frustumCullingEnabled = enabled
    if (!enabled && this.mapGroup) {
      // 禁用时显示所有对象
      this.mapGroup.traverse(obj => { obj.visible = true })
      if (this.labelGroup) {
        this.labelGroup.traverse(obj => { obj.visible = true })
      }
    }
    this.requestRender()
  }

  /**
   * 清除包围盒缓存（地图重建时调用）
   */
  clearBoundingBoxCache(): void {
    this.boundingBoxCache.clear()
  }

  /**
   * 更新控制器配置
   */
  updateControls(config: ControlsConfig): void {
    if (!this.controls) return
    this.controls.enablePan = config.enablePan !== false
    this.controls.enableZoom = config.enableZoom !== false
    this.controls.enableRotate = config.enableRotate !== false
  }

  /**
   * 更新相机参数
   */
  updateCamera(params: CameraParams): void {
    if (!this.camera || !this.controls) return
    const damping = this.controls.enableDamping
    this.controls.enableDamping = false
    this.controls.update()
    const pos = params.position || [0, 300, 400]
    const target = params.target || [0, 0, 0]
    this.camera.position.set(pos[0], pos[1], pos[2])
    if (params.fov && params.fov !== this.camera.fov) {
      this.camera.fov = params.fov
      this.camera.updateProjectionMatrix()
    }
    this.controls.target.set(target[0], target[1], target[2])
    this.controls.update()
    this.controls.enableDamping = damping
    this.requestRender()
  }

  /**
   * 处理窗口大小变化
   */
  handleResize(): void {
    if (!this.container || !this.camera || !this.renderer) return
    const width = this.container.clientWidth
    const height = this.container.clientHeight
    if (!width || !height) return
    this.camera.aspect = width / height
    this.camera.updateProjectionMatrix()
    this.renderer.setSize(width, height)
    if (this.labelRenderer) this.labelRenderer.setSize(width, height)
    this.requestRender()
  }

  /**
   * 清空地图组 - 正确释放资源
   */
  clearMapGroup(): void {
    if (!this.mapGroup) return
    this.disposeGroup(this.mapGroup)
    this.clearBoundingBoxCache()
    this.requestRender()
  }

  /**
   * 递归释放 Group 中的资源
   */
  private disposeGroup(group: THREE.Group): void {
    disposeMeshGroup(group)
  }

  /**
   * 清空标签组
   */
  clearLabelGroup(): void {
    if (!this.labelGroup) return
    const removeLabelsRecursive = (group: THREE.Group) => {
      while (group.children.length > 0) {
        const child = group.children[0]
        if ((child as any).element?.parentNode) {
          (child as any).element.parentNode.removeChild((child as any).element)
        } else if (child instanceof THREE.Group) {
          removeLabelsRecursive(child)
        }
        group.remove(child)
      }
    }
    removeLabelsRecursive(this.labelGroup)
    this.requestRender()
  }

  /**
   * 导出图片
   */
  exportImage(): void {
    if (!this.renderer) return
    if (this.renderOnDemand && this.scene && this.camera) this.renderer.render(this.scene, this.camera)
    const link = document.createElement('a')
    link.download = 'svg-map-3d.png'
    link.href = this.renderer.domElement.toDataURL('image/png')
    link.click()
  }

  /**
   * 销毁
   */
  dispose(): void {
    this.active = false
    this.onFrame = undefined
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId)
    }
    this.clearMapGroup()
    this.clearLabelGroup()
    if (this.renderer) { this.renderer.dispose(); this.renderer.forceContextLoss() }
    if (this.labelRenderer?.domElement.parentNode) {
      this.labelRenderer.domElement.parentNode.removeChild(this.labelRenderer.domElement)
    }
    if (this.controls) {
      this.controls.removeEventListener('change', this.requestRender)
      this.controls.removeEventListener('end', this.requestRender)
      this.controls.dispose()
    }
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused
    if (this.animationFrameId !== null) cancelAnimationFrame(this.animationFrameId)
    this.animationFrameId = null
    if (!paused) this.requestRender()
  }
}
