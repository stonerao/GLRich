// 地图构建器 - 负责构建 3D 地图
import * as THREE from 'three'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type {
  ParsedMapData,
  RegionData,
  RegionObject,
  SceneStyleConfig,
  ControlsConfig,
  MapOutlineCache,
  MapOuterGlow,
  MapSideWall,
  MapVisualEffects,
  TagsConfig,
  BuildParams
} from './types.js'
import {
  createRegionMesh,
  createShadowLayer,
  clearMaterialCache,
  clearShadowMaterialCache,
  getAllCachedBorderPoints,
  parseGeoJsonCoordinates,
  parseColorString
} from './geometry.js'
import {
  disposeMeshGroup,
  loadTexture,
  calculateShadowStyles,
  calculateShadowDepths,
  mapPlanarScale,
  mapDepth
} from './utils.js'
import { createMergedBorderGeometry, createBorderMaterial } from '../shaders.js'
import { svgRegionMatrix } from './svgTransform.js'
import { parseClippedSvgShapes } from './geometry/svgClip.js'
import { regionLabelAnchor } from './geometry/labelAnchor.js'
import { SideWallMaterial } from './geometry/sideWall.js'
import { attachMapGlow, createMapBase, createOutlineGlow, exteriorRings, outlineWidth } from './geometry/effects.js'

type LabelProjection = Pick<BuildParams, 'isGeoJson' | 'geoJsonScale' | 'coordinateRange'>

export class MapBuilder {
  private textureLoader = new THREE.TextureLoader()
  private blockTextureCache: THREE.Texture | null = null
  private outerTextureCache: THREE.Texture | null = null
  private sideTextureCache: THREE.Texture | null = null
  private sideWall?: SideWallMaterial
  private labelProjection?: LabelProjection
  private labelContent?: THREE.Group
  private applyOuterGlow?: (glow: MapOuterGlow) => void

  /**
   * 构建地图 - 分帧处理避免阻塞
   */
  async build(
    mapData: ParsedMapData,
    mapGroup: THREE.Group,
    labelGroup: THREE.Group,
    style: SceneStyleConfig,
    controlsConfig: ControlsConfig,
    tagsConfig: TagsConfig,
    signal?: AbortSignal,
    earthTextureUrl?: string,
    effects?: MapVisualEffects,
    outlines: MapOutlineCache = {}
  ): Promise<Record<string, RegionObject>> {
    const series = mapData.series || []
    const isGeoJson = mapData.geojson === true
    const earthTexture = isGeoJson ? earthTextureUrl : undefined
    const base = effects?.baseLayer.enabled ? effects.baseLayer : undefined
    const depth = mapDepth(controlsConfig)
    let glow = effects?.outerGlow
    this.applyOuterGlow = undefined
    this.disposeSideWall()
    const outerRegions = series.filter(region => region.isBorder && (isGeoJson ? region.coordinates : region.path))
    try {
      this.blockTextureCache = await loadTexture(earthTexture || style.blockTexture, this.textureLoader)
      signal?.throwIfAborted()
      if (earthTexture && this.blockTextureCache) {
        this.blockTextureCache.colorSpace = THREE.SRGBColorSpace
        this.blockTextureCache.wrapS = THREE.ClampToEdgeWrapping
        this.blockTextureCache.wrapT = THREE.ClampToEdgeWrapping
      }
      if (outerRegions.length && style.outBorderWidth > 0) this.outerTextureCache = await loadTexture(style.outBorderTexture, this.textureLoader)
      if (effects?.sideWall?.mode === 'texture' && depth > 0 && effects.sideWall.texture) {
        this.sideTextureCache = await loadTexture(effects.sideWall.texture, this.textureLoader)
        if (this.sideTextureCache) {
          this.sideTextureCache.colorSpace = THREE.SRGBColorSpace
          this.sideTextureCache.wrapS = THREE.ClampToEdgeWrapping
          this.sideTextureCache.wrapT = THREE.ClampToEdgeWrapping
        }
      }
      signal?.throwIfAborted()
      if (effects?.sideWall && depth > 0) {
        this.sideWall = new SideWallMaterial(style, Boolean(base), this.sideTextureCache)
        this.sideWall.update(effects.sideWall)
      }
    } catch (reason) {
      this.dispose()
      throw reason
    }

    // 清空现有内容和缓存
    clearMaterialCache()
    clearShadowMaterialCache()
    this.disposeMapGroup(mapGroup)

    const svgMapObj: Record<string, RegionObject> = {}
    const coordinateRange = mapData.coordinateRange || []

    let mapWidth = mapData._width || 100
    let mapHeight = mapData._height || 100

    let geoJsonScale = 1
    if (isGeoJson && coordinateRange.length === 4) {
      geoJsonScale = mapPlanarScale(mapWidth, mapHeight, style.sdkAppearance)
      mapWidth = mapWidth * geoJsonScale
      mapHeight = mapHeight * geoJsonScale
    }

    const scale = isGeoJson ? 1 : mapPlanarScale(mapWidth, mapHeight, style.sdkAppearance, false)

    const params: BuildParams = {
      isGeoJson,
      geographicTexture: Boolean(earthTexture),
      geoJsonScale,
      coordinateRange,
      mapWidth,
      mapHeight,
      scale,
      shapeCache: new Map(),
      svgOrigin: [mapData._minX || 0, mapData._minY || 0]
    }

    const innerGroup = new THREE.Group()
    mapGroup.add(innerGroup)
    const nonBorderRegions = series.filter(r => !r.isBorder)

    // 区域复杂度差异很大，按耗时让出主线程，后台标签页也能继续构建。
    const scheduler = (globalThis as typeof globalThis & { scheduler?: { yield?: () => Promise<void> } }).scheduler
    let sliceStart = performance.now()
    for (const region of nonBorderRegions) {
      if (performance.now() - sliceStart >= 8) {
        if (scheduler?.yield) await scheduler.yield()
        else await new Promise<void>(resolve => setTimeout(resolve, 0))
        sliceStart = performance.now()
      }
      signal?.throwIfAborted()
      const regionGroup = createRegionMesh(
        region,
        style,
        controlsConfig,
        params,
        this.blockTextureCache,
        Boolean(base),
        this.sideWall?.material
      )
      if (regionGroup.children.length > 0) {
        const item: RegionObject = { mesh: regionGroup, data: region }
        svgMapObj[region._id] = item
        const cached = params.shapeCache?.get(region._id)
        const points = isGeoJson && style.sdkAppearance
          ? (cached?.shapes || []).flatMap(shape => [shape.getPoints(1), ...shape.holes.map(hole => hole.getPoints(1))])
          : cached?.points || []
        if (effects && style.borderWidth > 0 && points.length) {
          item.createHoverOutline = () => {
            const width = outlineWidth(params, Math.max(0.24, (glow?.glowSize ?? 0.32) * 0.7))
            const outline = createOutlineGlow(points, style.borderHLColor, width, 0.92, glow?.isGlowBlending === true)
            if (outline) {
              outline.position.z = depth
              outline.renderOrder = 1001
            }
            return outline
          }
        }
        if (style.sdkAppearance && style.borderWidth > 0) {
          if (points.length) {
            const { color, opacity } = parseColorString(style.borderColor, 1)
            const factor = isGeoJson ? 60 / 400 : 1
            const border = new THREE.Mesh(createMergedBorderGeometry(points, depth, 0.5 * factor), createBorderMaterial(color, opacity, style.borderWidth * factor))
            border.userData.mapBorder = true
            border.renderOrder = 1000
            regionGroup.add(border)
          }
        }
        innerGroup.add(regionGroup)
      }
    }

    // 居中处理
    if (!isGeoJson) {
      innerGroup.scale.set(scale, scale, 1)
      innerGroup.position.x = -(mapWidth / 2 + (mapData._minX || 0)) * scale
      innerGroup.position.y = (mapHeight / 2 + (mapData._minY || 0)) * scale
    } else {
      innerGroup.position.x = -mapWidth / 2
      innerGroup.position.y = -mapHeight / 2
    }

    // 批量创建边框 - 合并所有区域的边框为单个几何体
    if (!style.sdkAppearance && style.borderWidth > 0) {
      const allBorderPoints = getAllCachedBorderPoints(params.shapeCache)
      if (allBorderPoints.length > 0) {
        const borderGeometry = createMergedBorderGeometry(allBorderPoints, depth, 0.5)

        if (borderGeometry.attributes.position && borderGeometry.attributes.position.count > 0) {
          const borderColorStr = style.borderColor || '#93EBF8'
          const { color: borderColor, opacity: borderOpacity } = parseColorString(borderColorStr, 1.0)
          const borderMaterial = createBorderMaterial(borderColor, borderOpacity, (style.borderWidth || 0.32) * 0.5)
          const borderMesh = new THREE.Mesh(borderGeometry, borderMaterial)
          // 设置渲染顺序，确保边框最后渲染
          borderMesh.renderOrder = 999
          innerGroup.add(borderMesh)

        }
      }
    }

    const readOuterPoints = () => outlines.explicit ??= outerRegions.flatMap(region => {
      const shapes = isGeoJson ? parseGeoJsonCoordinates(region._id, region.coordinates!, region._type!, geoJsonScale, coordinateRange, params.shapeCache) : parseClippedSvgShapes(region)
      const transform = isGeoJson ? null : svgRegionMatrix(region)
      return shapes.flatMap(shape => [shape.getPoints(30), ...shape.holes.map(hole => hole.getPoints(30))]).map(ring => transform ? ring.map(point => point.applyMatrix3(transform)) : ring)
    })
    const outerPoints = style.outBorderWidth > 0 ? readOuterPoints() : []
    if (outerPoints.length) {
      const geometry = createMergedBorderGeometry(outerPoints, depth, 0.5, Boolean(this.outerTextureCache))
      const { color, opacity } = parseColorString(style.outBorderColor[0] || style.borderColor, 1)
      const outline = new THREE.Mesh(geometry, createBorderMaterial(color, opacity, style.outBorderWidth * 0.5 * (isGeoJson && style.sdkAppearance ? 60 / 400 : 1), this.outerTextureCache))
      outline.renderOrder = 1000
      innerGroup.add(outline)
    }

    if (effects) {
      const decorations = new THREE.Group()
      decorations.position.copy(innerGroup.position)
      decorations.scale.copy(innerGroup.scale)
      mapGroup.add(decorations)
      if (base) decorations.add(createMapBase(svgMapObj, params, depth, base))

      const readGlowRings = () => {
        const points = readOuterPoints()
        return points.length ? points : (outlines.exterior ??= exteriorRings(svgMapObj, params))
      }
      const updateGlow = attachMapGlow(decorations, readGlowRings, params, depth, -(base?.gap ?? 0))
      this.applyOuterGlow = next => {
        glow = next
        updateGlow(next)
      }
      this.updateOuterGlow(effects.outerGlow)
    }

    // 旋转到 XZ 平面（每次重建都需要确保正确旋转）
    mapGroup.rotation.x = -Math.PI / 2

    // 创建阴影
    if (controlsConfig.shadow) {
      this.createShadows(mapGroup, series, style, controlsConfig, params, base ? base.gap + base.thickness : 0)
    }

    this.labelProjection = { isGeoJson, geoJsonScale, coordinateRange }
    this.labelContent = undefined
    this.updateLabels(labelGroup, mapData, tagsConfig, svgMapObj)

    return svgMapObj
  }

  /**
   * 释放地图组资源
   */
  private disposeMapGroup(mapGroup: THREE.Group): void {
    disposeMeshGroup(mapGroup)
  }

  /**
   * 创建阴影层
   */
  private createShadows(
    mapGroup: THREE.Group,
    series: RegionData[],
    style: SceneStyleConfig,
    controlsConfig: ControlsConfig,
    params: BuildParams,
    baseDepth: number
  ): void {
    const shadowType = controlsConfig.shadowType || '0'
    const shadowLayers = parseInt(controlsConfig.shadowLayers || '2')
    const styles = calculateShadowStyles(style, controlsConfig)
    const depths = calculateShadowDepths(controlsConfig)

    if (shadowType !== '0' && shadowLayers === 3) {
      mapGroup.add(createShadowLayer(series, depths.middle - baseDepth, styles.middle, params))
    }
    mapGroup.add(createShadowLayer(series, depths.shadow - baseDepth, styles.shadow, params))
  }

  /**
   * 创建标签
   */
  private applyLabels(
    labelGroup: THREE.Group,
    series: RegionData[],
    tagsConfig: TagsConfig,
    params: LabelProjection,
    svgMapObj: Record<string, RegionObject>
  ): void {
    let innerGroup = this.labelContent
    if (!innerGroup || innerGroup.parent !== labelGroup) {
      labelGroup.traverse(object => { if (object instanceof CSS2DObject) object.element.remove() })
      labelGroup.clear()
      innerGroup = new THREE.Group()
      const mapInner = Object.values(svgMapObj)[0]?.mesh.parent
      if (mapInner) {
        innerGroup.position.copy(mapInner.position)
        innerGroup.quaternion.copy(mapInner.quaternion)
        innerGroup.scale.copy(mapInner.scale)
      }
      labelGroup.add(innerGroup)
      labelGroup.rotation.set(-Math.PI / 2, 0, 0)
      this.labelContent = innerGroup
    }
    innerGroup.visible = tagsConfig.showTags !== false
    if (!innerGroup.visible) return

    const fontPixels = (tagsConfig.fontSize || 1.35) * 10
    const reference = tagsConfig.fontSizeReference ?? { width: 800, height: 600 }
    const nativeFontSize = tagsConfig.fontSizeMode === 'responsive'
      ? `min(${100 * fontPixels / reference.width}cqw, ${100 * fontPixels / reference.height}cqh)`
      : `${fontPixels}px`
    const [, north, east] = params.coordinateRange

    for (const region of series) {
      const item = svgMapObj[region._id]
      if (!item || !region.name) continue

      let label = item.label
      if (!label || label.parent !== innerGroup) {
        const centroid = params.isGeoJson ? region.properties?.centroid ?? region.properties?.center : undefined
        const preferred = Array.isArray(centroid) && Number.isFinite(centroid[0]) && Number.isFinite(centroid[1])
          ? new THREE.Vector3((east - centroid[0]) * params.geoJsonScale, (north - centroid[1]) * params.geoJsonScale, 0)
          : undefined
        const anchor = regionLabelAnchor(item.mesh, preferred)
        const element = document.createElement('div')
        element.className = 'map-label'
        element.style.whiteSpace = 'nowrap'
        element.style.pointerEvents = 'none'
        const text = document.createElement('span')
        text.textContent = region.name
        element.append(text)
        label = new CSS2DObject(element)
        label.userData = { regionId: region._id, regionName: region.name, originalPosition: anchor, surfaceZ: anchor.z }
        label.visible = item.mesh.visible
        innerGroup.add(label)
        item.label = label
      }

      const style = label.element.style
      style.color = tagsConfig.fontColor || '#d9f2ff'
      style.fontSize = `var(--svg-map-label-size, ${nativeFontSize})`
      style.fontWeight = tagsConfig.fontWeight === 2 ? 'bold' : 'normal'
      style.fontFamily = tagsConfig.fontFamily || ''
      style.textShadow = `0 0 ${tagsConfig.outlineWidth ?? 3}px ${tagsConfig.outlineColor || 'rgba(0,0,0,0.8)'}`
      const data = label.userData
      const anchor = data.originalPosition
      anchor.z = data.surfaceZ + (tagsConfig.height ?? 0)
      label.position.z = anchor.z + item.mesh.position.z
      const offset = tagsConfig.labelOffsets?.[region._id]
      const x = offset?.x ?? 0, y = offset?.y ?? 0
      if (data.offsetX !== x || data.offsetY !== y) {
        label.position.x = anchor.x + x
        label.position.y = anchor.y + y
        data.offsetX = x
        data.offsetY = y
      }
    }
  }

  updateOuterGlow(glow: MapOuterGlow): void {
    this.applyOuterGlow?.(glow)
  }

  updateSideWall(style: MapSideWall): void {
    this.sideWall?.update(style)
  }

  private disposeSideWall(): void {
    this.sideTextureCache?.dispose()
    this.sideTextureCache = null
    this.sideWall?.dispose()
    this.sideWall = undefined
  }

  dispose(): void {
    this.blockTextureCache?.dispose()
    this.blockTextureCache = null
    this.outerTextureCache?.dispose()
    this.outerTextureCache = null
    this.disposeSideWall()
    this.labelContent = undefined
    this.applyOuterGlow = undefined
  }

  updateLabels(
    labelGroup: THREE.Group,
    mapData: ParsedMapData,
    tagsConfig: TagsConfig,
    svgMapObj: Record<string, RegionObject>
  ): void {
    const projection = this.labelProjection ?? {
      isGeoJson: mapData.geojson === true,
      geoJsonScale: mapPlanarScale(mapData._width, mapData._height),
      coordinateRange: mapData.coordinateRange || []
    }
    this.applyLabels(labelGroup, mapData.series || [], tagsConfig, projection, svgMapObj)
  }
}
