// 图层类型定义
import * as THREE from 'three'
import type { RegionAnchor } from '../regions'

// 图层类型
export type LayerType = 'pointMap' | 'migrateMap' | 'heatMap' | 'barMap'

// 图层数据结构
export interface LayerData {
  relation: {
    area?: number | null
    longi?: number
    lati?: number
    name?: number
    measure?: number[]
    // 迁徙图层
    destArea?: number | null
    destLongi?: number
    destLati?: number
    destName?: number
    // 热力图层
    radius?: number
    height?: number
  }
  fieldName: string[]
  fieldCont: Array<Array<{ value: any; originValue: any }>>
}

// 基础图层配置
export interface BaseLayerConfig {
  id: string
  layerType: LayerType
  name: string
  visible: boolean
  offset: {
    xRatio: number
    yRatio: number
    xOffset: number
    yOffset: number
  }
}

// 标注点图层配置
export interface PointLayerConfig extends BaseLayerConfig {
  layerType: 'pointMap'
  size: number
  color: string
  hoverColor: string
  placement: string  // 1-立放 2-平放
  scalePattern: boolean
  type: number  // 0-普通 1-高级
  dynamic: {
    isPlay: boolean
    type: number  // 0-无 1-旋转 2-浮动
    perTime: number
    isRepeat: boolean
  }
  tags: {
    isShow: boolean
    fontSize: number
    fontColor: string
    fontHoverColor: string
    fontWeight: number
  }
  valueTags: {
    isShow: boolean
    fontSize: number
    fontColor: string
    fontHoverColor: string
    fontWeight: number
    verOffset: number
  }
  advanced: {
    size: number
    color: string
    bottomColor: string
    hoverColor: string
    bottomHoverColor: string
    lineShow: boolean
    bottomSize: number
  }
  renderSetting: {
    range: {
      setRange: boolean
      color: string[]
      min: string | number
      max: string | number
    }
  }
}

// 迁徙图层配置
export interface MigrateLayerConfig extends BaseLayerConfig {
  layerType: 'migrateMap'
  scalePattern: boolean
  startPoint: {
    type: number
    size: number
    color: string
    hoverColor: string
    placement: number
    dynamic: { isPlay: boolean; type: number; perTime: number; isRepeat: boolean }
    tags: { isShow: boolean; fontSize: number; fontColor: string; fontHoverColor: string }
  }
  endPoint: {
    type: number
    size: number
    color: string
    hoverColor: string
    placement: number
    dynamic: { isPlay: boolean; type: number; perTime: number; isRepeat: boolean }
    tags: { isShow: boolean; fontSize: number; fontColor: string; fontHoverColor: string }
  }
  migLine: {
    style: number  // 0-虚线 1-实线
    blendStyle: number
    color: string
    hoverColor: string
    angleRatio: string
    heightRatio: string
    dynamic: {
      tailStyle: string
      color: string
      perTime: number
      isRepeat: boolean
    }
    point: { size: number; color: string; angle: number }
  }
  renderSetting: {
    range: { setRange: boolean; color: string[]; min: string | number; max: string | number }
  }
}

// 热力图层配置
export interface HeatLayerConfig extends BaseLayerConfig {
  layerType: 'heatMap'
  maximum: string | number
  minimum: string | number
  scopeRatio: number
  maxcolor: string
  mincolor: string
  blurRadius: number
  opacity: number
}

// 柱状图层配置
export interface BarLayerConfig extends BaseLayerConfig {
  layerType: 'barMap'
  barWidth: number
  barMaxHeight: number
  barColor: string
  barHoverColor: string
  showValue: boolean
  valueColor: string
  valueFontSize: number
}

// 图层配置联合类型
export type LayerConfig = PointLayerConfig | MigrateLayerConfig | HeatLayerConfig | BarLayerConfig

// 图层实例接口
export interface LayerInstance {
  id: string
  name: string
  type: LayerType
  config: LayerConfig
  group: THREE.Group
  data: LayerData | null
  visible: boolean
  unplacedRows: number
  setRegionAnchors(anchors: RegionAnchor[]): void

  setData(data: LayerData): void
  setConfig(config: Partial<LayerConfig>): void
  setVisible(visible: boolean): void
  animate(delta: number): boolean
  update(): void
  dispose(): void
}

// 数据点
export interface DataPoint {
  radius?: number
  height?: number
  x: number
  y: number
  z: number
  name: string
  value: number | null
  originData: any
}
