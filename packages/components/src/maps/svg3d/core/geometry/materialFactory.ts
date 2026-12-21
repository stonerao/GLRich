/**
 * 材质工厂模块 - 创建和管理材质
 */
import * as THREE from 'three'
import type { SceneStyleConfig, ParsedColor } from '../types.js'

/**
 * 解析颜色字符串
 */
export function parseColorString(colorStr: string, defaultOpacity: number): ParsedColor {
  let color: THREE.Color
  let opacity = defaultOpacity

  // 处理 8 位十六进制颜色 (#RRGGBBAA)
  if (colorStr.startsWith('#') && colorStr.length === 9) {
    const alphaHex = colorStr.slice(7, 9)
    opacity = parseInt(alphaHex, 16) / 255
    colorStr = colorStr.slice(0, 7)
  }

  if (colorStr.startsWith('rgba') || colorStr.startsWith('rgb')) {
    const match = colorStr.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+))?\s*\)/)
    if (match) {
      color = new THREE.Color(parseInt(match[1]) / 255, parseInt(match[2]) / 255, parseInt(match[3]) / 255)
      if (match[4]) opacity = parseFloat(match[4])
    } else {
      color = new THREE.Color('#000000')
    }
  } else {
    try {
      color = new THREE.Color(colorStr)
    } catch {
      color = new THREE.Color('#000000')
    }
  }

  return { color, opacity }
}

/**
 * 区块材质配置
 */
export interface RegionMaterials {
  topMaterial: THREE.MeshPhongMaterial
  sideMaterial: THREE.MeshPhongMaterial
}

/**
 * 为单个区块创建独立材质
 */
export function createRegionMaterials(
  style: SceneStyleConfig,
  blockTexture: THREE.Texture | null,
  textureBlendMode: string = '1',
  geographicTexture = false,
  sharedSideMaterial?: THREE.MeshPhongMaterial
): RegionMaterials {
  const blockColors = style.blockColor || ['#00196e']
  const topColorStr = blockColors[0] || '#00196e'
  const sideColorStr = blockColors[1] || blockColors[0] || '#00196e'

  // 解析颜色
  const { color: topColor, opacity: topOpacity } = parseColorString(topColorStr, 0.9)
  const { color: sideColor, opacity: sideOpacity } = parseColorString(sideColorStr, 0.8)

  // 创建顶面材质
  const topMaterialOptions: THREE.MeshPhongMaterialParameters = {
    transparent: !geographicTexture,
    opacity: geographicTexture ? 1 : topOpacity,
    side: THREE.DoubleSide
  }

  if (blockTexture) {
    topMaterialOptions.map = blockTexture
    if (geographicTexture) {
      topMaterialOptions.color = 0xffffff
    } else if (textureBlendMode === '2') {
      // 融合模式: 纹理与区块颜色混合
      topMaterialOptions.color = topColor
      topMaterialOptions.combine = THREE.MultiplyOperation
    } else {
      // 高亮模式: 纹理突出显示
      topMaterialOptions.color = 0xffffff
      topMaterialOptions.emissive = new THREE.Color(0x333333)
      topMaterialOptions.emissiveMap = blockTexture
      topMaterialOptions.emissiveIntensity = 0.5
    }
  } else {
    topMaterialOptions.color = topColor
  }

  const topMaterial = new THREE.MeshPhongMaterial(topMaterialOptions)
  if (geographicTexture) topMaterial.userData.geographicTexture = true
  const sideMaterial = sharedSideMaterial ?? new THREE.MeshPhongMaterial({
    color: sideColor,
    transparent: true,
    opacity: sideOpacity,
    side: THREE.DoubleSide
  })

  return { topMaterial, sideMaterial }
}

/**
 * 创建阴影材质
 */
export function createShadowMaterial(color: THREE.Color, opacity: number): THREE.MeshBasicMaterial {
  return new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity,
    side: THREE.DoubleSide
  })
}

/**
 * 清除材质缓存（保留接口兼容性）
 */
export function clearMaterialCache(): void {
  // 不再使用材质缓存，每个区块创建独立材质
}

/**
 * 清除阴影材质缓存（保留接口兼容性）
 */
export function clearShadowMaterialCache(): void {
  // 不再使用阴影材质缓存
}
