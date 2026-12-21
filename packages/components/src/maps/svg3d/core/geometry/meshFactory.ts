/**
 * Mesh 工厂模块 - 创建 3D 网格对象
 */
import * as THREE from 'three'
import type { RegionData, SceneStyleConfig, ControlsConfig, BuildParams, ParsedColor } from '../types.js'
import { mapDepth } from '../utils.js'
import { svgRegionMatrix, transformSvgGeometry } from '../svgTransform.js'
import { parseGeoJsonCoordinates, getCachedShapes } from './shapeParser.js'
import { parseClippedSvgShapes } from './svgClip.js'
import { createRegionMaterials, createShadowMaterial } from './materialFactory.js'
import { applySideWallUv } from './sideWall.js'

function applySurfaceUv(geometry: THREE.ExtrudeGeometry, params: BuildParams) {
  const { uv, position } = geometry.attributes
  const [, north, east] = params.coordinateRange
  for (let index = 0; index < uv.count; index++) {
    const x = position.getX(index)
    const y = position.getY(index)
    if (params.geographicTexture) {
      // 还原原始经纬度，保留世界和各级子图在全球影像中的位置。
      const longitude = east - x / params.geoJsonScale
      const latitude = north - y / params.geoJsonScale
      uv.setXY(index, (longitude + 180) / 360, (latitude + 90) / 180)
    } else {
      uv.setXY(index, x / params.mapWidth, 1 - y / params.mapHeight)
    }
  }
  uv.needsUpdate = true
}

/**
 * 创建区块 3D 网格
 */
export function createRegionMesh(
  regionData: RegionData,
  style: SceneStyleConfig,
  controlsConfig: ControlsConfig,
  params: BuildParams,
  blockTexture: THREE.Texture | null,
  shadeSide = false,
  sharedSideMaterial?: THREE.MeshPhongMaterial
): THREE.Group {
  const group = new THREE.Group()
  const textureBlendMode = style.textureHighlightMode || '1'

  let shapes: THREE.Shape[] = []
  if (params.isGeoJson && regionData.coordinates) {
    shapes = parseGeoJsonCoordinates(
      regionData._id,
      regionData.coordinates,
      regionData._type!,
      params.geoJsonScale,
      params.coordinateRange,
      params.shapeCache
    )
  } else if (regionData.path) {
    shapes = parseClippedSvgShapes(regionData)
    const transform = svgRegionMatrix(regionData)
    const points = shapes.flatMap(shape => [shape.getPoints(30), ...shape.holes.map(hole => hole.getPoints(30))])
      .map(ring => ring.map(point => point.applyMatrix3(transform)))
    params.shapeCache?.set(regionData._id, { shapes, points })
  }

  if (shapes.length === 0) {
    if (!regionData.viewportClips?.length && !regionData.pathClips?.length) console.warn('[meshFactory] 无法解析区块形状:', regionData._id, regionData.name)
    return group
  }



  // 为每个区块创建独立材质
  const materials = createRegionMaterials(style, blockTexture, textureBlendMode, params.geographicTexture, sharedSideMaterial)
  const baseDepth = mapDepth(controlsConfig)
  const shaded = shadeSide && baseDepth > 0
  if (!sharedSideMaterial) materials.sideMaterial.vertexColors = shaded

  let hasValidMesh = false

  shapes.forEach((shape, shapeIndex) => {
    try {
      // 验证 shape 的有效性
      const shapePoints = shape.getPoints(params.isGeoJson ? 1 : 12)
      if (shapePoints.length < 3) {
        console.warn('[meshFactory] shape 点数不足:', regionData._id, shapeIndex, shapePoints.length)
        return
      }

      // 检查孔洞的有效性
      const validHoles: THREE.Path[] = []
      for (const hole of shape.holes) {
        const holePoints = hole.getPoints(params.isGeoJson ? 1 : 12)
        if (holePoints.length >= 3) {
          validHoles.push(hole)
        }
      }
      if (validHoles.length !== shape.holes.length) {
        shape.holes = validHoles
      }

      // 创建几何体
      const geometry = new THREE.ExtrudeGeometry(shape, {
        depth: baseDepth,
        bevelEnabled: false,
        curveSegments: params.isGeoJson ? 1 : 12,
        steps: 1
      })

      if (!geometry.attributes.position || geometry.attributes.position.count === 0) {
        console.warn('[meshFactory] 几何体无效:', regionData._id)
        geometry.dispose()
        return
      }

      if (shaded) {
        const position = geometry.attributes.position
        const colors = new Uint8Array(position.count * 3)
        for (let i = 0; i < position.count; i++) {
          const shade = Math.round(255 * THREE.MathUtils.lerp(0.35, 1, position.getZ(i) / baseDepth))
          colors.fill(shade, i * 3, i * 3 + 3)
        }
        geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3, true))
      }
      if (blockTexture && geometry.attributes.uv) applySurfaceUv(geometry, params)

      if (!params.isGeoJson) transformSvgGeometry(geometry, regionData)
      if (sharedSideMaterial && baseDepth > 0) applySideWallUv(geometry)

      // 创建 Mesh
      const mesh = new THREE.Mesh(geometry, [materials.topMaterial, materials.sideMaterial])
      const adcode = regionData.properties?.adcode ? String(regionData.properties.adcode) : ''
      mesh.userData = { regionId: regionData._id, regionName: regionData.name, regionData, adcode }

      if (!params.isGeoJson && regionData.pathTrans) {
        mesh.position.x += regionData.pathTrans[0]
        mesh.position.y -= regionData.pathTrans[1]
      }
      group.add(mesh)
      hasValidMesh = true
    } catch (e) {
      // 捕获 ExtrudeGeometry 的错误
    }
  })

  // 释放不需要的材质
  if (!hasValidMesh) {
    materials.topMaterial.dispose()
    if (!sharedSideMaterial) materials.sideMaterial.dispose()
  }

  return group
}

/**
 * 创建阴影层
 */
export function createShadowLayer(
  series: RegionData[],
  depth: number,
  layerStyle: ParsedColor,
  params: BuildParams
): THREE.Group {
  const innerGroup = new THREE.Group()

  series.forEach((region) => {
    if (region.isBorder) return

    // 优先使用缓存的 shapes
    let shapes = getCachedShapes(region._id, params.shapeCache)

    if (shapes.length === 0) {
      if (params.isGeoJson && region.coordinates) {
        shapes = parseGeoJsonCoordinates(
          region._id,
          region.coordinates,
          region._type!,
          params.geoJsonScale,
          params.coordinateRange,
          params.shapeCache
        )
      } else if (region.path) {
        shapes = parseClippedSvgShapes(region)
      }
    }

    shapes.forEach((shape) => {
      const geometry = new THREE.ShapeGeometry(shape)
      if (!params.isGeoJson) transformSvgGeometry(geometry, region)
      const material = createShadowMaterial(layerStyle.color, layerStyle.opacity)
      const mesh = new THREE.Mesh(geometry, material)
      mesh.position.z = depth

      if (!params.isGeoJson && region.pathTrans) {
        mesh.position.x += region.pathTrans[0]
        mesh.position.y -= region.pathTrans[1]
      }
      innerGroup.add(mesh)
    })
  })

  // 居中处理
  if (!params.isGeoJson) {
    innerGroup.scale.set(params.scale, params.scale, 1)
    innerGroup.position.x = -(params.mapWidth / 2 + (params.svgOrigin?.[0] || 0)) * params.scale
    innerGroup.position.y = (params.mapHeight / 2 + (params.svgOrigin?.[1] || 0)) * params.scale
  } else {
    innerGroup.position.x = -params.mapWidth / 2
    innerGroup.position.y = -params.mapHeight / 2
  }

  return innerGroup
}
