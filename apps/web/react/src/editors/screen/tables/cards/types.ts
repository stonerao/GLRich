export interface CardSlotConfig {
  id: string
  type: 'text' | 'number' | 'image' | 'icon' | 'progress' | 'button'
  // 位置
  x: number
  y: number
  w: number
  h: number
  // 字段绑定
  field: string
  // 文字配置
  textConfig?: {
    fontSize: number
    color: string
    colorEnd: string
    fontWeight: string
    textAlign: 'left' | 'center' | 'right'
    prefix: string
    suffix: string
    overflow: 'none' | 'ellipsis' | 'scroll' // 超出处理：不处理、省略、左右滚动
  }
  // 数字配置
  numberConfig?: {
    fontSize: number
    color: string
    colorEnd: string
    fontWeight: string
    precision: number
    showSeparator: boolean
    prefix: string
    suffix: string
    animation: boolean
  }
  // 图片配置
  imageConfig?: {
    fit: 'contain' | 'cover' | 'fill' | 'none'
    radius: number
  }
  // 图标配置
  iconConfig?: {
    size: number
    color: string
    iconName: string
  }
  // 进度条配置
  progressConfig?: {
    type: 'line' | 'circle'
    strokeWidth: number
    color: string
    trackColor: string
    showText: boolean
    max: number // 最大值，默认100
    textColor: string // 文字颜色（独立于进度颜色）
    textSize: number // 文字大小
  }
  // 下载按钮配置
  buttonConfig?: {
    defaultImage: string // 默认背景图片
    hoverImage: string // 移入背景图片
    downloadUrlField: string // 下载URL字段（从数据中获取）
    downloadUrl: string // 固定下载URL
    // 文字配置
    text: string // 按钮文字
    fontSize: number // 文字大小
    fontColor: string // 文字颜色
  }
}

// 翻页按钮配置
export interface PaginationButtonConfig {
  show: boolean
  position: 'both' | 'top' | 'bottom' | 'left' | 'right'
  type: 'arrow' | 'icon' | 'image'
  prevIcon: string
  nextIcon: string
  prevImage: string
  nextImage: string
  size: number
  color: string
  gap: number
  disabledStyle: 'hide' | 'gray' | 'keep'
}

// 分页指示器配置
export interface PaginationIndicatorConfig {
  show: boolean
  position: 'bottom' | 'top' | 'left' | 'right'
  type: 'dot' | 'line' | 'number'
  size: number
  color: string
  activeColor: string
  gap: number
  clickable: boolean
}

export interface CardListOption {
  // 数据
  dataset: any[]
  // 布局
  direction: 'vertical' | 'horizontal'
  pageSize: number
  cardGap: number
  cardHeight: number
  cardWidth: number | 'auto'
  // 卡片边距
  cardMarginTop: number
  cardMarginBottom: number
  cardMarginLeft: number
  cardMarginRight: number
  // 滚动/翻页
  autoScroll: boolean
  scrollInterval: number
  scrollType: 'single' | 'page' | 'manual'
  animationDuration: number
  pauseOnHover: boolean
  loop: boolean
  // 翻页按钮
  paginationButton: PaginationButtonConfig
  // 分页指示器
  paginationIndicator: PaginationIndicatorConfig
  // 卡片样式
  cardStyle: {
    backgroundColor: string
    backgroundColorEnd: string
    backgroundAngle: number
    backgroundImage: string
    borderWidth: number
    borderColor: string
    borderStyle: string
    borderRadius: number
    padding: number
  }
  // 激活状态配置
  activeConfig: {
    enabled: boolean
    position: number // 激活第几条（从1开始）
    effect: 'none' | 'scale' | 'scale3d' | 'carousel3d' | 'glow' | 'border' | 'shadow' | 'pulse'
    // 缩放
    scale: number
    // 边框
    borderColor: string
    borderWidth: number
    // 发光
    glowColor: string
    glowSize: number
    // 阴影
    shadowColor: string
    shadowSize: number
    // 3D 轮播
    perspective: number // 透视距离
    rotateY: number // Y轴旋转角度
    translateZ: number // Z轴位移
    sideScale: number // 两侧卡片缩放
    sideOpacity: number // 两侧卡片透明度
  }
  // 卡片模板槽位
  slots: CardSlotConfig[]
}

