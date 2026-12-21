/**
 * 统一颜色选择器类型定义
 */

// 渐变颜色对象
export interface GradientColor {
  type: 'linear' | 'radial'
  angle?: number // 线性渐变角度
  cssDirection?: string
  x?: number // 径向渐变中心 x
  y?: number // 径向渐变中心 y
  r?: number // 径向渐变半径
  ry?: number // 径向渐变的纵向半径
  cssRadial?: { shape: 'circle' | 'ellipse'; size: 'closest-side' | 'farthest-side' | 'closest-corner' | 'farthest-corner' }
  colorStops: Array<{
    offset: number // 0-1
    color: string
  }>
}

// 颜色值类型（支持纯色字符串或渐变对象）
export type ColorValue = string | GradientColor | null | undefined

// 颜色选择器模式
export type ColorPickerMode = 'simple' | 'gradient' | 'full'

// 显示方式
export type ColorPickerDisplay = 'inline' | 'popover' | 'modal'

// 尺寸
export type ColorPickerSize = 'small' | 'medium' | 'large'

// 组件 Props
export interface VColorPickerProps {
  // 颜色值
  modelValue: ColorValue
  // 模式：simple(仅纯色) | gradient(支持渐变) | full(全功能)
  mode?: ColorPickerMode
  // 显示方式
  display?: ColorPickerDisplay
  // 是否显示透明度
  showAlpha?: boolean
  // 预设颜色
  presets?: string[]
  // 尺寸
  size?: ColorPickerSize
  // 禁用
  disabled?: boolean
  // 弹窗标题
  title?: string
  // 颜色格式
  format?: 'hex' | 'rgb' | 'hsl'
}

// 默认预设颜色
export const DEFAULT_PRESETS = [
  '#1890ff', '#52c41a', '#faad14', '#f5222d', '#722ed1',
  '#eb2f96', '#13c2c2', '#fa8c16', '#a0d911', '#2f54eb',
  '#fadb14', '#ff4d4f', '#9254de', '#ff85c0', '#36cfc9',
  '#ffc53d', '#bae637', '#597ef7', '#ffec3d', '#ff7a45'
]

// 默认渐变预设
export const DEFAULT_GRADIENT_PRESETS: GradientColor[] = [
  {
    type: 'linear',
    angle: 90,
    colorStops: [
      { offset: 0, color: '#00d4ff' },
      { offset: 1, color: '#0078ff' }
    ]
  },
  {
    type: 'linear',
    angle: 90,
    colorStops: [
      { offset: 0, color: '#ff6b6b' },
      { offset: 1, color: '#ffd93d' }
    ]
  },
  {
    type: 'linear',
    angle: 135,
    colorStops: [
      { offset: 0, color: '#667eea' },
      { offset: 1, color: '#764ba2' }
    ]
  },
  {
    type: 'linear',
    angle: 90,
    colorStops: [
      { offset: 0, color: '#11998e' },
      { offset: 1, color: '#38ef7d' }
    ]
  }
]

// 工具函数：判断是否为渐变色
export function isGradientColor(color: unknown): color is GradientColor {
  return color !== null && typeof color === 'object' && 'colorStops' in color
}

export function isCssGradientString(value: unknown): value is string {
  return typeof value === 'string' && /^(linear|radial|conic)-gradient\(/i.test(value.trim())
}

function splitCssFunctionArgs(value: string): string[] {
  const args: string[] = []
  let depth = 0
  let start = 0

  for (let index = 0; index < value.length; index += 1) {
    const char = value[index]
    if (char === '(') depth += 1
    if (char === ')') depth = Math.max(0, depth - 1)
    if (char === ',' && depth === 0) {
      args.push(value.slice(start, index).trim())
      start = index + 1
    }
  }

  args.push(value.slice(start).trim())
  return args.filter(Boolean)
}

function getFunctionBody(value: string): string {
  const start = value.indexOf('(')
  const end = value.lastIndexOf(')')
  return start >= 0 && end > start ? value.slice(start + 1, end) : ''
}

function readCssColorToken(value: string): string | null {
  const color = value.trim()
  if (!color) return null

  const functionMatch = color.match(/^(rgba?|hsla?)\(/i)
  if (functionMatch) {
    const end = color.indexOf(')')
    return end > 0 ? color.slice(0, end + 1) : null
  }

  const hexMatch = color.match(/^#[0-9a-fA-F]{3,8}\b/)
  if (hexMatch) return hexMatch[0]

  const keywordMatch = color.match(/^[a-zA-Z]+/)
  if (keywordMatch) {
    const keyword = keywordMatch[0].toLowerCase()
    if (!['to', 'circle', 'ellipse', 'at', 'from', 'in'].includes(keyword)) return keywordMatch[0]
  }

  return null
}

export function getCssGradientFirstColor(value: unknown, fallback = '#1890ff'): string {
  if (isGradientColor(value)) return value.colorStops[0]?.color || fallback
  if (typeof value !== 'string') return fallback

  const trimmed = value.trim()
  if (!isCssGradientString(trimmed)) return trimmed || fallback

  const args = splitCssFunctionArgs(getFunctionBody(trimmed))
  for (const arg of args) {
    const color = readCssColorToken(arg)
    if (color) return color
  }

  return fallback
}

function parseCssStops(args: string[]): GradientColor['colorStops'] | null {
  if (args.length < 2) return null
  const parsed: Array<{ color: string; offset: number | null }> = []
  for (const arg of args) {
    const color = readCssColorToken(arg)
    if (!color) return null
    const position = arg.slice(color.length).trim()
    const match = position.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))%$/)
    if (position && !match) return null
    const offset = match ? Number(match[1]) / 100 : null
    if (offset !== null && (offset < 0 || offset > 1)) return null
    parsed.push({ color, offset })
  }
  parsed[0].offset ??= 0
  parsed[parsed.length - 1].offset ??= 1
  let anchor = 0
  for (let index = 1; index < parsed.length; index += 1) {
    const offset = parsed[index].offset
    if (offset === null) continue
    const start = parsed[anchor].offset!
    const end = Math.max(start, offset)
    parsed[index].offset = end
    for (let missing = anchor + 1; missing < index; missing += 1) {
      parsed[missing].offset = start + (end - start) * (missing - anchor) / (index - anchor)
    }
    anchor = index
  }
  return parsed.map(stop => ({ ...stop, offset: stop.offset! }))
}

export function parseCssLinearGradient(value: string): GradientColor | null {
  const trimmed = value.trim()
  if (!/^linear-gradient\(/i.test(trimmed)) return null
  const args = splitCssFunctionArgs(getFunctionBody(trimmed))
  if (!args.length) return null

  let angle = 180
  let cssDirection: string | undefined
  let colorArgs = args
  const firstArg = args[0].trim().toLowerCase().replace(/\s+/g, ' ')
  const angleMatch = firstArg.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+))(deg|grad|rad|turn)$/)
  if (angleMatch) {
    const value = Number(angleMatch[1])
    angle = angleMatch[2] === 'turn' ? value * 360 : angleMatch[2] === 'rad' ? value * 180 / Math.PI : angleMatch[2] === 'grad' ? value * .9 : value
    colorArgs = args.slice(1)
  } else if (firstArg.startsWith('to ')) {
    const directions: Record<string, number> = {
      'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270,
      'to top right': 45, 'to right top': 45, 'to bottom right': 135, 'to right bottom': 135,
      'to bottom left': 225, 'to left bottom': 225, 'to top left': 315, 'to left top': 315
    }
    if (!(firstArg in directions)) return null
    angle = directions[firstArg]
    if (firstArg.split(' ').length === 3) cssDirection = firstArg
    colorArgs = args.slice(1)
  }
  const colorStops = parseCssStops(colorArgs)
  return colorStops ? { type: 'linear', angle, ...(cssDirection ? { cssDirection } : {}), colorStops } : null
}

export function parseCssRadialGradient(value: string): GradientColor | null {
  const trimmed = value.trim()
  if (!/^radial-gradient\(/i.test(trimmed)) return null
  const args = splitCssFunctionArgs(getFunctionBody(trimmed))
  const number = '([+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+))'
  const fixed = args[0]?.match(new RegExp(`^ellipse\\s+${number}%\\s+${number}%\\s+at\\s+${number}%\\s+${number}%$`, 'i'))
  if (fixed) {
    const r = Number(fixed[1]) / 100, ry = Number(fixed[2]) / 100
    if (r < 0 || ry < 0) return null
    const colorStops = parseCssStops(args.slice(1))
    return colorStops ? { type: 'radial', x: Number(fixed[3]) / 100, y: Number(fixed[4]) / 100, r, ry, colorStops } : null
  }
  const hasDescriptor = /^(?:circle\b|ellipse\b|closest-side\b|farthest-side\b|closest-corner\b|farthest-corner\b|at\b)/i.test(args[0] || '')
  const descriptor = hasDescriptor ? args[0] : ''
  const auto = descriptor.match(new RegExp(`^(?:(circle|ellipse))?(?:\\s*(closest-side|farthest-side|closest-corner|farthest-corner))?(?:\\s*at\\s+${number}%\\s+${number}%)?$`, 'i'))
  if (!auto) return null
  const colorStops = parseCssStops(hasDescriptor ? args.slice(1) : args)
  if (!colorStops) return null
  const shape = (auto[1]?.toLowerCase() || 'ellipse') as 'circle' | 'ellipse'
  const size = (auto[2]?.toLowerCase() || 'farthest-corner') as NonNullable<GradientColor['cssRadial']>['size']
  return { type: 'radial', x: auto[3] === undefined ? .5 : Number(auto[3]) / 100, y: auto[4] === undefined ? .5 : Number(auto[4]) / 100, cssRadial: { shape, size }, colorStops }
}

export function parseCssGradient(value: string): GradientColor | null {
  return parseCssLinearGradient(value) || parseCssRadialGradient(value)
}

// 工具函数：获取颜色的 CSS 值
export function getColorCssValue(color: ColorValue): string {
  if (!color) return 'transparent'
  if (typeof color === 'string') return color
  if (isGradientColor(color)) {
    const stops = color.colorStops
      .map(s => `${s.color} ${s.offset * 100}%`)
      .join(', ')
    if (color.type === 'linear') {
      return `linear-gradient(${color.cssDirection || `${color.angle ?? 90}deg`}, ${stops})`
    }
    const radius = color.cssRadial ? `${color.cssRadial.shape} ${color.cssRadial.size}` : `ellipse ${(color.r ?? .5) * 100}% ${(color.ry ?? color.r ?? .5) * 100}%`
    return `radial-gradient(${radius} at ${(color.x ?? .5) * 100}% ${(color.y ?? .5) * 100}%, ${stops})`
  }
  return 'transparent'
}

// 工具函数：获取渐变的起始颜色
export function getGradientStartColor(color: ColorValue): string {
  if (isGradientColor(color) && color.colorStops.length > 0) {
    return color.colorStops[0].color
  }
  return typeof color === 'string' ? color : '#1890ff'
}

// 工具函数：获取渐变的结束颜色
export function getGradientEndColor(color: ColorValue): string {
  if (isGradientColor(color) && color.colorStops.length > 1) {
    return color.colorStops[color.colorStops.length - 1].color
  }
  return typeof color === 'string' ? color : '#1890ff'
}

// 工具函数：创建渐变色对象
export function createGradientColor(
  startColor: string,
  endColor: string,
  angle: number = 90,
  type: 'linear' | 'radial' = 'linear'
): GradientColor {
  return {
    type,
    angle,
    colorStops: [
      { offset: 0, color: startColor },
      { offset: 1, color: endColor }
    ]
  }
}

// 工具函数：解析颜色值为统一格式
export function parseColorValue(value: any): ColorValue {
  if (!value) return null
  if (typeof value === 'string' && isCssGradientString(value)) return parseCssGradient(value) || value
  if (typeof value === 'string') return value
  if (typeof value === 'object' && value.colorStops) {
    return value as GradientColor
  }
  return null
}
