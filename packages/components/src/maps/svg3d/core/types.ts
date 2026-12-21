// SVG 3D 地图核心类型定义
import * as THREE from 'three'
import { CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js'
import type { MultiPolygon } from 'polygon-clipping'

export interface SvgViewportClip {
  x: number
  y: number
  width: number
  height: number
  transform: [number, number, number, number, number, number]
}

// 区域数据
export interface RegionData {
  _id: string
  name: string
  featureId?: string | number
  path?: string
  pathTrans?: number[]
  pathTransform?: [number, number, number, number]
  viewportClips?: SvgViewportClip[]
  pathClips?: MultiPolygon[]
  fillRule?: 'nonzero' | 'evenodd'
  coordinates?: any[]
  _type?: string
  isBorder: boolean
  properties?: Record<string, any>
  height?: number
  value?: number
}

// 解析后的地图数据
export interface ParsedMapData {
  series: RegionData[]
  _hasBorder: boolean
  _width: number
  _height: number
  _minX?: number
  _minY?: number
  geojson?: boolean
  coordinateRange?: number[]
}

// 区域对象
export interface RegionObject {
  mesh: THREE.Group
  data: RegionData
  label?: CSS2DObject
  createHoverOutline?: () => THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | undefined
}

// 下钻路径项
export interface DrillPathItem {
  name: string
  level: number
  regionId: string
  adcode: string
  svgSource: string
  properties?: Record<string, unknown>
}

// 场景样式配置
export interface SceneStyleConfig {
  sdkAppearance?: boolean
  blockColor: string[]
  highLightColor: string
  borderColor: string
  borderHLColor: string
  borderWidth: number
  borderStyle: number
  outBorderColor: string[]
  outBorderWidth: number
  isHighlight: boolean
  blockTexture: string
  outBorderTexture: string
  textureHighlightMode: string
}

export interface MapHoverMotion {
  enterMs: number
  leaveMs: number
}

export interface MapBaseLayer {
  enabled: boolean
  color: string
  thickness: number
  gap: number
}

export interface MapSideWall {
  mode: 'style' | 'gradient' | 'texture'
  topColor: string
  bottomColor: string
  texture: string
}

export interface MapOuterGlow {
  glowShow: boolean
  glowColor: string
  glowSize: number
  glowIntensity: number
  glowPlace: 1 | 2 | 3
  isGlowBlending: boolean
}

export interface MapOutlineCache {
  explicit?: THREE.Vector2[][]
  exterior?: THREE.Vector2[][]
}

export interface MapVisualEffects {
  baseLayer: MapBaseLayer
  outerGlow: MapOuterGlow
  sideWall?: MapSideWall
}

// 控制器配置
export interface ControlsConfig {
  enablePan: boolean
  enableZoom: boolean
  enableRotate: boolean
  suspend: boolean
  shadow: boolean
  shadowColor: string
  shadowRate: number
  shadowType: string
  shadowLayers: string
  blockMouseDown: number
  suspendHeight?: number
  sideHeight?: number
  enableHover?: boolean
  enableClick?: boolean
}

// 标签配置
export interface TagsConfig {
  showTags: boolean
  fontFamily?: string
  outlineWidth?: number
  outlineColor?: string
  height?: number
  fontColor: string
  fontHover: string
  fontSize: number
  fontSizeMode?: 'fixed' | 'responsive'
  fontSizeReference?: { width: number; height: number }
  fontWeight: number
  labelOffsets?: Record<string, { x: number; y: number }>
}

// 下钻配置
export interface ChildMapRule {
  parent: string
  key: string
  map: string
  source?: string | { type: 'Feature' | 'FeatureCollection'; [key: string]: unknown }
}

export interface DrillDownConfig {
  regionKey?: string
  children?: ChildMapRule[]
  type: string
  autoFilter: boolean
  levels: { name: string; level: number; enabled: boolean; dimension: string }[]
  backPath: {
    show: boolean
    x: string
    y: string
    fontSize: number
    fontColor: string
    triggerEvent: boolean
  }
}

// 相机参数
export interface CameraParams {
  fov: number
  position: number[]
  target: number[]
}

// 颜色解析结果
export interface ParsedColor {
  color: THREE.Color
  opacity: number
}

// 构建参数
export interface BuildParams {
  isGeoJson: boolean
  geographicTexture?: boolean
  geoJsonScale: number
  coordinateRange: number[]
  mapWidth: number
  mapHeight: number
  scale: number
  shapeCache?: Map<string, { shapes: THREE.Shape[]; points: THREE.Vector2[][] }>
  svgOrigin?: [number, number]
}
