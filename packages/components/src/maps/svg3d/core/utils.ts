// 工具函数模块
import * as THREE from 'three'
import type { ParsedColor, ControlsConfig, SceneStyleConfig } from './types.js'

export function mapDepth(controls: ControlsConfig): number {
  return controls.sideHeight ?? Math.max(0.5, Math.min(controls.shadowRate || 3, 10))
}

// SDK 示例按东右北上展示，最长边为 60；已有地图沿用原场景坐标。
export function mapPlanarScale(width: number, height: number, sdkAppearance = false, geographic = true): number {
  const scale = (sdkAppearance ? 60 : 400) / Math.max(width || 100, height || 100)
  return sdkAppearance && geographic ? -scale : scale
}

/**
 * 解析颜色字符串（支持 hex、hex8、rgb、rgba 格式）
 */
export function parseColorString(colorStr: string): ParsedColor {
  let color: THREE.Color
  let opacity = 1

  if (!colorStr) {
    return { color: new THREE.Color(0x000000), opacity: 0 }
  }

  if (colorStr.startsWith('rgba')) {
    const match = colorStr.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/)
    if (match) {
      color = new THREE.Color(parseInt(match[1]) / 255, parseInt(match[2]) / 255, parseInt(match[3]) / 255)
      if (match[4]) opacity = parseFloat(match[4])
    } else {
      color = new THREE.Color(0x000000)
    }
  } else if (colorStr.startsWith('rgb')) {
    const match = colorStr.match(/rgb\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)/)
    if (match) {
      color = new THREE.Color(parseInt(match[1]) / 255, parseInt(match[2]) / 255, parseInt(match[3]) / 255)
    } else {
      color = new THREE.Color(0x000000)
    }
  } else if (colorStr.startsWith('#')) {
    if (colorStr.length === 9) {
      const hex = colorStr.slice(1, 7)
      const alpha = parseInt(colorStr.slice(7, 9), 16) / 255
      color = new THREE.Color('#' + hex)
      opacity = alpha
    } else {
      color = new THREE.Color(colorStr)
    }
  } else {
    try {
      color = new THREE.Color(colorStr)
    } catch {
      color = new THREE.Color(0x000000)
    }
  }

  return { color, opacity }
}

/**
 * 计算阴影层样式
 */
export function calculateShadowStyles(
  style: SceneStyleConfig,
  controlsConfig: ControlsConfig
): { middle: ParsedColor; shadow: ParsedColor } {
  const shadowType = controlsConfig.shadowType || '0'
  const shadowLayers = parseInt(controlsConfig.shadowLayers || '2')
  const blockColors = style.blockColor || ['#00196e']
  const shadowColorStr = controlsConfig.shadowColor || '#063380'

  const sc = parseColorString(shadowColorStr)
  const bc: Array<ParsedColor | null> = blockColors.map((c: string) => c ? parseColorString(c) : null)

  const stp = shadowType === '1' ? 1 : 0
  const sl = shadowLayers

  // 中间层颜色
  const sc0 = (bc[1] && stp === 1) ? bc[1] : sc
  // 底层颜色
  const sc1 = (bc[sl - 1] && stp === 1) ? bc[sl - 1]! : sc0
  // 透明度系数
  const mp = (bc[1] && stp === 1) ? 1 : 0.85
  const sp = (bc[sl - 1] || stp === 0) ? 1 : bc[1] ? mp * 0.85 : 0.5

  return {
    middle: { color: sc0.color, opacity: sc0.opacity * mp },
    shadow: { color: sc1.color, opacity: sc1.opacity * sp }
  }
}

/**
 * 计算阴影层深度
 */
export function calculateShadowDepths(
  controlsConfig: ControlsConfig
): { middle: number; shadow: number } {
  const shadowRate = Math.max(0.1, Math.min(10, controlsConfig.shadowRate || 3))

  return {
    middle: -((shadowRate + 1.1) * 0.4),
    shadow: shadowRate < 1 ? -1 - shadowRate : -shadowRate - 1.1
  }
}

/**
 * 加载纹理
 */
export async function loadTexture(
  url: string,
  textureLoader: THREE.TextureLoader
): Promise<THREE.Texture | null> {
  if (!url) return null

  try {
    return await new Promise<THREE.Texture>((resolve, reject) => {
      textureLoader.load(
        url,
        (texture) => {
          texture.wrapS = THREE.RepeatWrapping
          texture.wrapT = THREE.RepeatWrapping
          texture.repeat.set(1, 1)
          resolve(texture)
        },
        undefined,
        reject
      )
    })
  } catch {
    throw new Error('地图纹理读取失败，请检查资源地址或访问权限')
  }
}

/**
 * 相机动画
 */
export function animateCameraTo(
  camera: THREE.PerspectiveCamera,
  controls: any,
  targetPosition: THREE.Vector3,
  targetLookAt: THREE.Vector3,
  duration: number = 500
): () => void {
  const startPosition = camera.position.clone()
  const startTarget = controls.target.clone()
  const startTime = Date.now()
  let frame: number | undefined, active = true

  const animate = () => {
    if (!active) return
    const elapsed = Date.now() - startTime
    const progress = Math.min(elapsed / duration, 1)
    const easeProgress = 1 - Math.pow(1 - progress, 3)

    camera.position.lerpVectors(startPosition, targetPosition, easeProgress)
    controls.target.lerpVectors(startTarget, targetLookAt, easeProgress)
    controls.update()

    if (progress < 1) {
      frame = requestAnimationFrame(animate)
    }
  }

  animate()
  return () => { active = false; if (frame !== undefined) cancelAnimationFrame(frame) }
}

// 多岛区域共用顶面/侧面材质；一次清图只释放每份自有资源一次。
export function disposeMeshGroup(root: THREE.Group): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  const groups: THREE.Group[] = []
  root.traverse(object => {
    if (object instanceof THREE.Group) groups.push(object)
    if (!(object instanceof THREE.Mesh)) return
    geometries.add(object.geometry)
    for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material)
  })
  for (const geometry of geometries) geometry.dispose()
  for (const material of materials) material.dispose()
  for (const group of groups.reverse()) group.clear()
}
