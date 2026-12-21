import type { InsightFilterFields } from '@w3d/screen-core';
import type { StatusRule } from '../monitor/status';
export interface CellConditionalRule {
  enabled: boolean
  column: number // 应用到哪一列（索引）
  operator: 'gte' | 'gt' | 'lte' | 'lt' | 'eq' | 'neq' | 'contains'
  value: number | string
  // 文字样式
  textColor: string
  textColorEnd: string
  // 背景样式
  bgColor: string
  bgColorEnd: string
  // 图标配置
  iconEnabled: boolean
  iconType: 'default' | 'iconify' | 'upload'
  defaultIcon: 'up' | 'down'
  iconifyName: string
  iconUrl: string
  iconSize: number
  iconColor: string
  iconPosition: 'left' | 'right'
}

// 列配置
export interface ColumnConfig {
  key: string
  title: string
  width: number
  align: 'left' | 'center' | 'right'
  textColor: string
  fontSize: number
  ellipsis: boolean // 超出省略
}

// 行点击事件配置
export interface RowClickConfig {
  enabled: boolean
  highlightColor: string
  // 可扩展：跳转、联动等
}

export interface ScrollTableOption {
  selectionMode?: 'entities' | 'records'
  filterScope?: string
  filterFields?: InsightFilterFields
  timeScope?: string
  timeFilter?: 'none' | 'range' | 'cursor'
  timeZone?: string
  readingControls?: boolean
  rowKeyField?: string
  entityField?: string
  statusField?: string
  statusRules?: StatusRule[]
  interactionScope?: string
  dataMode?: 'sample' | 'bound' | 'pending'
  // 数据
  dataset: any[][]

  // 列配置
  columns: ColumnConfig[]

  // 表头样式
  headerShow: boolean
  headerHeight: number
  headerBgColor: string
  headerBgImage: string
  headerTextColor: string
  headerFontSize: number
  headerFontWeight: 'normal' | 'bold'
  headerGap: number
  headerWrap: boolean // 表头文字超出是否换行

  // 数据行样式
  rowHeight: number
  rowGap: number
  rowBgColor: string
  rowBgColorAlt: string
  rowBgImage: string
  rowBgImageAlt: string
  rowTextColor: string
  rowFontSize: number
  rowHoverColor: string

  // 序号列
  showIndex: boolean
  indexHeader: string
  indexWidth: number
  indexBgColor: string
  indexTextColor: string

  // 边框样式
  borderShow: boolean
  borderColor: string
  borderWidth: number

  // 滚动配置
  autoScroll: boolean
  scrollDirection: 'up' | 'down'
  scrollSpeed: number // 轮播间隔时间(秒)
  visibleRows: number
  carousel: 'single' | 'page'
  pauseOnHover: boolean

  // 条件渲染规则
  conditionalRules: CellConditionalRule[]

  // 行点击
  rowClick: RowClickConfig
}

