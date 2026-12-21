import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { OBJLoader } from 'three/addons/loaders/OBJLoader.js'
import { FBXLoader } from 'three/addons/loaders/FBXLoader.js'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

const BACKGROUND_COLOR = 0x1a1a2e

type LightConfig = {
  type: string
  energy: number
  angle: number
  r: number
  g: number
  b: number
}

type DynamicSkyConfig = {
  enabled: boolean
  brightness: number
  shadow_saturation: number
  sky_color: string
  horizon_color: string
  cloud_color: string
  sun_color: string
  cloud_opacity: number
  cloud_density: number
  sun_value: number
  soft_hard: number
  sun_direction_x: number
  sun_direction_y: number
  sun_direction_z: number
}

export class PreviewManager {
  container: HTMLElement
  scene: THREE.Scene
  currentModel: THREE.Object3D | null
  sceneLights: Array<any>
  lightHelpers: Array<any>
  sunLight: THREE.DirectionalLight | null
  skyLight: THREE.HemisphereLight | null
  generatedEnvironment: THREE.Texture | null
  selectedMeshNames: Set<string>
  aoStrength: number
  _animating: boolean
  modelBounds: { center: THREE.Vector3; size: THREE.Vector3; maxDimension: number } | null
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer
  controls: OrbitControls
  ambientLight: THREE.AmbientLight
  grid: THREE.GridHelper
  _onResize: () => void
  private disposed = false
  private animationFrame = 0
  private modelGeneration = 0
  private modelUrls = new Set<string>()
  private environmentGeneration = 0
  private environmentTarget: THREE.WebGLRenderTarget | null = null
  private cancelHDRLoad: (() => void) | null = null

  constructor(container: HTMLElement) {
    this.container = container
    this.scene = new THREE.Scene()
    this.scene.background = new THREE.Color(BACKGROUND_COLOR)
    this.currentModel = null
    this.sceneLights = []
    this.lightHelpers = []
    this.sunLight = null
    this.skyLight = null
    this.generatedEnvironment = null
    this.selectedMeshNames = new Set()
    this.aoStrength = 1
    this._animating = true
    this.modelBounds = null

    RectAreaLightUniformsLib.init()

    const width = container.clientWidth
    const height = container.clientHeight

    this.camera = new THREE.PerspectiveCamera(50, width / height, 0.01, 1000)
    this.camera.position.set(3, 2, 3)

    this.renderer = new THREE.WebGLRenderer({ antialias: true })
    this.renderer.setSize(width, height)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1
    container.appendChild(this.renderer.domElement)

    this.controls = new OrbitControls(this.camera, this.renderer.domElement)
    this.controls.enableDamping = true
    this.controls.dampingFactor = 0.08

    this.ambientLight = new THREE.AmbientLight(0xffffff, 0.15)
    this.scene.add(this.ambientLight)

    this.grid = new THREE.GridHelper(10, 20, 0x444466, 0x333355)
    this.scene.add(this.grid)

    this._onResize = () => {
      const nextWidth = this.container.clientWidth
      const nextHeight = this.container.clientHeight
      this.camera.aspect = nextWidth / nextHeight
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(nextWidth, nextHeight)
    }
    window.addEventListener('resize', this._onResize)

    this._animate()
  }

  _animate() {
    if (!this._animating) return
    this.animationFrame = requestAnimationFrame(() => this._animate())
    this.controls.update()
    this.renderer.render(this.scene, this.camera)
  }

  setAmbientIntensity(value?: number) {
    this.ambientLight.intensity = Number(value ?? 0.15)
  }

  setAOStrength(value?: number) {
    this.aoStrength = THREE.MathUtils.clamp(Number(value ?? 1), 0, 2)
    this.setSelectedMeshes([...this.selectedMeshNames])
  }

  _disposeEnvironmentTexture() {
    if (this.scene.environment === this.generatedEnvironment) this.scene.environment = null
    if (this.scene.background === this.generatedEnvironment) this.scene.background = new THREE.Color(BACKGROUND_COLOR)
    this.environmentTarget?.dispose()
    this.environmentTarget = null
    this.generatedEnvironment = null
  }

  private cancelPendingHDR() {
    this.environmentGeneration++
    this.cancelHDRLoad?.()
  }

  _resetBackground() {
    if (!this.scene.environment && !this.sunLight && !this.skyLight) {
      this.scene.background = new THREE.Color(BACKGROUND_COLOR)
    }
  }

  loadHDR(file: File): Promise<void> {
    if (this.disposed) return Promise.resolve()
    this.cancelPendingHDR()
    const generation = this.environmentGeneration
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(file)
      let pmrem: THREE.PMREMGenerator | undefined
      let settled = false
      const finish = (error?: unknown) => {
        if (settled) return
        settled = true
        pmrem?.dispose()
        URL.revokeObjectURL(url)
        if (this.cancelHDRLoad === cancel) this.cancelHDRLoad = null
        if (error !== undefined) reject(error)
        else resolve()
      }
      const cancel = () => finish()
      this.cancelHDRLoad = cancel
      try {
        const generator = new THREE.PMREMGenerator(this.renderer)
        pmrem = generator
        generator.compileEquirectangularShader()
        new HDRLoader().load(url, texture => {
          try {
            if (this.disposed || generation !== this.environmentGeneration) return
            const target = generator.fromEquirectangular(texture)
            this._disposeEnvironmentTexture()
            this.environmentTarget = target
            this.generatedEnvironment = target.texture
            this.scene.environment = target.texture
            this.scene.background = target.texture
          } catch (error) {
            finish(error)
          } finally {
            texture.dispose()
            finish()
          }
        }, undefined, finish)
      } catch (error) {
        finish(error)
      }
    })
  }

  clearHDR() {
    this.cancelPendingHDR()
    this._disposeEnvironmentTexture()
    this.scene.environment = null
    this._resetBackground()
  }

  updateDynamicSky(params: DynamicSkyConfig) {
    this.cancelPendingHDR()
    const skyColor = this._parseColor(params.sky_color, '#6fd6ff')
    const horizonColor = this._parseColor(params.horizon_color, '#f5d1d1')
    const cloudColor = this._parseColor(params.cloud_color, '#ffffff')
    const sunColor = this._parseColor(params.sun_color, '#ffffff')
    const brightness = Number(params.brightness ?? 1)
    const cloudOpacity = Number(params.cloud_opacity ?? 1)
    const sunValue = Number(params.sun_value ?? 1)
    const softHard = Number(params.soft_hard ?? 1)
    const shadowSaturation = Number(params.shadow_saturation ?? 1)
    const sunDirection = this._parseDirection([
      params.sun_direction_x,
      params.sun_direction_y,
      params.sun_direction_z,
    ])

    if (!this.sunLight) {
      this.sunLight = new THREE.DirectionalLight(0xffffff, 5)
      this.scene.add(this.sunLight)
      this.scene.add(this.sunLight.target)
    }

    if (!this.skyLight) {
      this.skyLight = new THREE.HemisphereLight(0xffffff, 0x444444, 1)
      this.scene.add(this.skyLight)
    }

    this.sunLight.color.copy(sunColor)
    this.sunLight.position.copy(sunDirection.clone().multiplyScalar(50))
    this.sunLight.target.position.set(0, 0, 0)
    this.sunLight.intensity = Math.max(sunValue, 0) * 5

    this.skyLight.color.copy(skyColor.clone().lerp(cloudColor, cloudOpacity * 0.2))
    this.skyLight.groundColor.copy(horizonColor)
    this.skyLight.intensity = Math.max(brightness, 0) * 1.4
    this.ambientLight.color.copy(
      skyColor.clone().lerp(horizonColor, 0.35).lerp(cloudColor, cloudOpacity * 0.15),
    )

    const background = horizonColor.clone().lerp(skyColor, 0.6).lerp(cloudColor, cloudOpacity * 0.08)
    this.scene.background = background
    const gridMaterials = Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material]
    gridMaterials.forEach(material => {
      material.opacity = THREE.MathUtils.clamp(0.45 + softHard * 0.25, 0.2, 0.85)
      material.transparent = true
      if ('color' in material && material.color) {
        material.color.copy(horizonColor.clone().multiplyScalar(0.35 + shadowSaturation * 0.12))
      }
    })

    this._disposeEnvironmentTexture()
    this.scene.environment = null
  }

  clearDynamicSky() {
    if (this.sunLight) {
      this.scene.remove(this.sunLight)
      this.scene.remove(this.sunLight.target)
      this.sunLight.dispose()
      this.sunLight = null
    }

    if (this.skyLight) {
      this.scene.remove(this.skyLight)
      this.skyLight.dispose()
      this.skyLight = null
    }

    this.ambientLight.color.set(0xffffff)
    const gridMaterials = Array.isArray(this.grid.material) ? this.grid.material : [this.grid.material]
    gridMaterials.forEach((material, index) => {
      material.opacity = 1
      material.transparent = false
      if ('color' in material && material.color) {
        material.color.set(index === 0 ? 0x444466 : 0x333355)
      }
    })
    this._resetBackground()
  }

  updateLights(lights: LightConfig[]) {
    this.sceneLights.forEach(light => {
      this.scene.remove(light)
      if (light.target) {
        this.scene.remove(light.target)
      }
      light.dispose()
    })
    this.lightHelpers.forEach(helper => {
      this.scene.remove(helper)
      helper.dispose()
    })
    this.sceneLights = []
    this.lightHelpers = []

    lights.forEach(config => {
      const color = new THREE.Color(config.r, config.g, config.b)
      const energy = config.energy
      const angleRad = THREE.MathUtils.degToRad(config.angle)
      let light: any = null

      switch (config.type) {
        case 'POINT':
          light = new THREE.PointLight(color, energy, 50)
          this.lightHelpers.push(new THREE.PointLightHelper(light, 0.3))
          break
        case 'SPOT':
          light = new THREE.SpotLight(color, energy, 50, Math.PI / 4)
          light.target.position.set(0, 0, 0)
          this.scene.add(light.target)
          this.lightHelpers.push(new THREE.SpotLightHelper(light))
          break
        case 'AREA':
          light = new THREE.RectAreaLight(color, energy, 4, 4)
          break
        case 'SUN':
        default:
          light = new THREE.DirectionalLight(color, energy)
          light.target.position.set(0, 0, 0)
          this.scene.add(light.target)
          this.lightHelpers.push(new THREE.DirectionalLightHelper(light, 0.5))
          break
      }

      const distance = 5
      if (config.type === 'SUN') {
        light.position.set(0, distance * Math.cos(angleRad), distance * Math.sin(angleRad))
      } else {
        light.position.set(
          distance * Math.sin(angleRad) * 0.5,
          distance * Math.cos(angleRad),
          distance * Math.sin(angleRad) * 0.5,
        )
      }

      if (config.type === 'AREA') {
        light.lookAt(0, 0, 0)
      }

      this.sceneLights.push(light)
      this.scene.add(light)
    })

    this.lightHelpers.forEach(helper => this.scene.add(helper))
  }

  clearModel() {
    this.modelGeneration++
    this.modelUrls.forEach(url => URL.revokeObjectURL(url))
    this.modelUrls.clear()
    if (this.currentModel) {
      this.scene.remove(this.currentModel)
      this._disposeObject(this.currentModel)
      this.currentModel = null
    }
    this.modelBounds = null
  }

  async loadModel(file: File) {
    if (this.disposed) throw new Error('Preview manager has been disposed')
    this.clearModel()
    const generation = this.modelGeneration

    const extension = file.name.split('.').pop()?.toLowerCase()
    const url = URL.createObjectURL(file)
    this.modelUrls.add(url)
    let model: THREE.Object3D

    try {
      if (extension === 'glb' || extension === 'gltf') {
        model = await this._loadGLTF(url)
      } else if (extension === 'fbx') {
        model = await this._loadFBX(url)
      } else if (extension === 'obj') {
        model = await this._loadOBJ(url)
      } else {
        throw new Error(`Unsupported preview format: ${extension}`)
      }
    } finally {
      if (this.modelUrls.delete(url)) URL.revokeObjectURL(url)
    }

    if (this.disposed || generation !== this.modelGeneration) {
      this._disposeObject(model)
      throw new DOMException('Preview load cancelled', 'AbortError')
    }
    try {
      this._prepareModel(model)
      this.currentModel = model
      this.scene.add(model)
      this._fitCamera(model)
      this.setSelectedMeshes([...this.selectedMeshNames])
      return this._getModelInfo(model)
    } catch (error) {
      this.scene.remove(model)
      this._disposeObject(model)
      this.currentModel = null
      throw error
    }
  }

  setSelectedMeshes(names: string[] = []) {
    this.selectedMeshNames = new Set(names)
    if (!this.currentModel) return

    const hasSelection = this.selectedMeshNames.size > 0
    this.currentModel.traverse((child: any) => {
      if (!child.isMesh) return
      const meshName = child.userData.previewMeshName || child.name
      const isSelected = this.selectedMeshNames.has(meshName)
      this._applySelectionState(child, isSelected, hasSelection)
    })
  }

  _prepareModel(model: THREE.Object3D) {
    let meshIndex = 0
    const originalMaterials = new Set<THREE.Material>()
    model.traverse((child: any) => {
      if (!child.isMesh) return
      meshIndex += 1
      if (!child.name) {
        child.name = `Mesh_${meshIndex}`
      }
      child.userData.previewMeshName = child.name
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.forEach((material: THREE.Material) => {
        if (material) originalMaterials.add(material)
      })
      child.material = this._cloneMaterials(child.material)
      this._rememberMaterialState(child)
      child.castShadow = true
      child.receiveShadow = true
    })
    originalMaterials.forEach(material => material.dispose())
  }

  _cloneMaterials(material: any) {
    if (Array.isArray(material)) {
      return material.map(item => item.clone())
    }
    return material ? material.clone() : material
  }

  _rememberMaterialState(mesh: any) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    materials.forEach((material: any) => {
      if (!material || material.userData.__selectionBase) return
      material.userData.__selectionBase = {
        color: material.color ? material.color.clone() : null,
        emissive: material.emissive ? material.emissive.clone() : null,
        emissiveIntensity: material.emissiveIntensity ?? 1,
        opacity: material.opacity ?? 1,
        transparent: material.transparent ?? false,
      }
    })
  }

  _restoreMaterialState(material: any) {
    if (!material || !material.userData.__selectionBase) return
    const base = material.userData.__selectionBase
    if (material.color && base.color) {
      material.color.copy(base.color)
    }
    if (material.emissive && base.emissive) {
      material.emissive.copy(base.emissive)
    }
    if ('emissiveIntensity' in material) {
      material.emissiveIntensity = base.emissiveIntensity
    }
    material.opacity = base.opacity
    material.transparent = base.transparent
    material.needsUpdate = true
  }

  _applySelectionState(mesh: any, isSelected: boolean, hasSelection: boolean) {
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material]
    materials.forEach((material: any) => {
      this._restoreMaterialState(material)
      if (!material) return

      this._applyApproximateAO(material)

      if (!hasSelection) return

      if (isSelected) {
        if (material.emissive) {
          material.emissive.setHex(0xff8a00)
          material.emissiveIntensity = 0.45
        } else if (material.color) {
          material.color.lerp(new THREE.Color(0xffb347), 0.35)
        }
      } else {
        material.transparent = true
        material.opacity = Math.min(material.opacity, 0.18)
      }

      material.needsUpdate = true
    })
  }

  _applyApproximateAO(material: any) {
    const base = material?.userData?.__selectionBase
    if (!material || !base) return

    if ('aoMapIntensity' in material && material.aoMap) {
      material.aoMapIntensity = this.aoStrength
    }

    if (material.color && base.color) {
      const shadeFactor = THREE.MathUtils.clamp(1 - this.aoStrength * 0.18, 0.64, 1)
      material.color.multiplyScalar(shadeFactor)
    }

    if (material.emissive && base.emissive) {
      const emissiveFactor = THREE.MathUtils.clamp(1 - this.aoStrength * 0.08, 0.72, 1)
      material.emissive.multiplyScalar(emissiveFactor)
    }
  }

  _loadGLTF(url: string) {
    return new Promise<THREE.Object3D>((resolve, reject) => {
      new GLTFLoader().load(url, gltf => {
        this._applyMaterialDepthDefaults(gltf.scene)
        resolve(gltf.scene)
      }, undefined, reject)
    })
  }

  _loadFBX(url: string) {
    return new Promise<THREE.Object3D>((resolve, reject) => {
      new FBXLoader().load(url, object => {
        this._applyMaterialDepthDefaults(object)
        resolve(object)
      }, undefined, reject)
    })
  }

  _loadOBJ(url: string) {
    return new Promise<THREE.Object3D>((resolve, reject) => {
      new OBJLoader().load(url, object => {
        this._applyMaterialDepthDefaults(object)
        resolve(object)
      }, undefined, reject)
    })
  }

  _applyMaterialDepthDefaults(object: THREE.Object3D) {
    object?.traverse?.((child: any) => {
      if (!child?.isMesh || !child.material) return
      const materials = Array.isArray(child.material) ? child.material : [child.material]
      materials.forEach((material: any) => {
        if (!material) return
        if ('depthWrite' in material) material.depthWrite = true
        if ('depthTest' in material) material.depthTest = true
        material.needsUpdate = true
      })
    })
  }

  _fitCamera(object: THREE.Object3D) {
    const box = new THREE.Box3().setFromObject(object)
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const maxDimension = Math.max(size.x, size.y, size.z) || 1
    const distance = maxDimension * 2

    this.camera.position.set(center.x + distance * 0.6, center.y + distance * 0.4, center.z + distance * 0.6)
    this.controls.target.copy(center)
    this.camera.near = Math.max(maxDimension * 0.001, 0.01)
    this.camera.far = maxDimension * 100
    this.camera.updateProjectionMatrix()
    this.controls.update()
    this.modelBounds = {
      center: center.clone(),
      size: size.clone(),
      maxDimension,
    }
  }

  _getModelInfo(object: THREE.Object3D) {
    let meshCount = 0
    let totalVertices = 0
    let totalFaces = 0
    const meshDetails: Array<Record<string, any>> = []

    object.traverse((child: any) => {
      if (!child.isMesh) return
      meshCount += 1

      const geometry = child.geometry
      const vertices = geometry?.attributes?.position ? geometry.attributes.position.count : 0
      const faces = geometry?.index
        ? geometry.index.count / 3
        : geometry?.attributes?.position
          ? geometry.attributes.position.count / 3
          : 0

      totalVertices += vertices
      totalFaces += faces
      meshDetails.push({
        name: child.userData.previewMeshName || child.name || `Mesh_${meshCount}`,
        vertices: Math.round(vertices),
        faces: Math.round(faces),
      })
    })

    return {
      meshCount,
      totalVertices: Math.round(totalVertices),
      totalFaces: Math.round(totalFaces),
      meshDetails,
    }
  }

  _disposeObject(object: any) {
    const geometries = new Set<THREE.BufferGeometry>()
    const materials = new Set<THREE.Material>()
    const textures = new Set<THREE.Texture>()
    const skeletons = new Set<THREE.Skeleton>()
    object.traverse((child: any) => {
      if (child.geometry) geometries.add(child.geometry)
      if (child.isSkinnedMesh) skeletons.add(child.skeleton)
      if (child.material) {
        const meshMaterials = Array.isArray(child.material) ? child.material : [child.material]
        meshMaterials.forEach((material: THREE.Material) => {
          if (!material) return
          materials.add(material)
          for (const value of Object.values(material)) {
            if (value && typeof value === 'object' && 'isTexture' in value && (value as any).isTexture) {
              textures.add(value as THREE.Texture)
            }
          }
        })
      }
    })
    geometries.forEach(geometry => geometry.dispose())
    textures.forEach(texture => texture.dispose())
    materials.forEach(material => material.dispose())
    skeletons.forEach(skeleton => skeleton.dispose())
  }

  _parseColor(value: string, fallback: string) {
    try {
      return new THREE.Color(value || fallback)
    } catch {
      return new THREE.Color(fallback)
    }
  }

  _parseDirection(values: Array<number | string | undefined>) {
    const vector = new THREE.Vector3(Number(values[0] ?? 0), Number(values[1] ?? 0), Number(values[2] ?? 1))
    if (vector.lengthSq() < 1e-6) {
      vector.set(0, 0, 1)
    }
    return vector.normalize()
  }

  getViewState() {
    const target = this.controls?.target ?? new THREE.Vector3()
    const modelCenter = this.modelBounds?.center ?? new THREE.Vector3()
    const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0).normalize()
    const upWorld = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1).normalize()
    const backward = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 2).normalize()
    return {
      cameraPosition: [
        Number(this.camera.position.x.toFixed(6)),
        Number(this.camera.position.y.toFixed(6)),
        Number(this.camera.position.z.toFixed(6)),
      ],
      cameraTarget: [
        Number(target.x.toFixed(6)),
        Number(target.y.toFixed(6)),
        Number(target.z.toFixed(6)),
      ],
      cameraFov: Number(this.camera.fov.toFixed(4)),
      cameraUp: [
        Number(this.camera.up.x.toFixed(6)),
        Number(this.camera.up.y.toFixed(6)),
        Number(this.camera.up.z.toFixed(6)),
      ],
      cameraRight: [
        Number(right.x.toFixed(6)),
        Number(right.y.toFixed(6)),
        Number(right.z.toFixed(6)),
      ],
      cameraUpWorld: [
        Number(upWorld.x.toFixed(6)),
        Number(upWorld.y.toFixed(6)),
        Number(upWorld.z.toFixed(6)),
      ],
      cameraBackward: [
        Number(backward.x.toFixed(6)),
        Number(backward.y.toFixed(6)),
        Number(backward.z.toFixed(6)),
      ],
      viewportWidth: Math.max(Math.round(this.container.clientWidth || 0), 1),
      viewportHeight: Math.max(Math.round(this.container.clientHeight || 0), 1),
      modelCenter: [
        Number(modelCenter.x.toFixed(6)),
        Number(modelCenter.y.toFixed(6)),
        Number(modelCenter.z.toFixed(6)),
      ],
      modelMaxDimension: Number((this.modelBounds?.maxDimension ?? 1).toFixed(6)),
    }
  }

  captureScreenshot() {
    this.renderer.render(this.scene, this.camera)
    return this.renderer.domElement.toDataURL('image/png')
  }

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this._animating = false
    cancelAnimationFrame(this.animationFrame)
    window.removeEventListener('resize', this._onResize)
    this.controls.dispose()
    this.clearDynamicSky()
    this.clearHDR()
    this.clearModel()
    this.updateLights([])
    this._disposeObject(this.grid)
    this.scene.clear()
    this.renderer.dispose()
    this.renderer.forceContextLoss()
    if (this.renderer.domElement.parentNode) {
      this.renderer.domElement.parentNode.removeChild(this.renderer.domElement)
    }
  }
}
