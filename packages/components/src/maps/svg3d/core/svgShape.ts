import { isVisibleSvgShape } from './svgInstances.js'
import { readSvgTransform, svgOptionalShapeLength, svgShapeLength } from './svgTransform.js'
import type { SvgStyles } from './svgStyles.js'

export interface SvgShape {
  node: Element
  path: string
  transform: ReturnType<typeof readSvgTransform>
  fillRule: 'nonzero' | 'evenodd'
}

const tags = ['path', 'rect', 'polygon', 'circle', 'ellipse', 'polyline'] as const
type ShapeTag = (typeof tags)[number]

function polygonPath(raw: string): string | null {
  const text = raw.trim(), numbers: number[] = []
  const pattern = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g
  let end = 0
  for (const match of text.matchAll(pattern)) {
    const between = text.slice(end, match.index)
    if (!numbers.length && between !== '') return null
    if (numbers.length && (between ? !/^(?:\s+|\s*,\s*)$/.test(between) : !/^[+-]/.test(match[0]))) return null
    const value = Number(match[0])
    if (!Number.isFinite(value)) return null
    numbers.push(value)
    end = match.index! + match[0].length
  }
  if (text.slice(end).trim() || numbers.length < 6 || numbers.length % 2) return null
  let result = `M${numbers[0]} ${numbers[1]}`
  for (let index = 2; index < numbers.length; index += 2) result += ` L${numbers[index]} ${numbers[index + 1]}`
  return result + ' Z'
}

function paintValue(node: Element, property: string, styles?: SvgStyles): string {
  return ((styles ? styles.css(node, property) : (node as SVGElement).style?.getPropertyValue(property)) || node.getAttribute(property) || '').trim().toLowerCase()
}

function hasPolylineFill(node: Element, styles?: SvgStyles): boolean {
  // 仅有描边的折线不能生成实心地图块。
  for (let current: Element | null = node; current; current = current.parentElement) {
    const value = paintValue(current, 'fill', styles)
    if (value && value !== 'inherit' && value !== 'unset') return value !== 'none'
  }
  return true
}

function rectPath(node: Element, styles?: SvgStyles): string | null {
  const x = svgShapeLength(node, 'x', 'x', styles), y = svgShapeLength(node, 'y', 'y', styles)
  const w = svgShapeLength(node, 'width', 'x', styles), h = svgShapeLength(node, 'height', 'y', styles)
  if (w <= 0 || h <= 0) return null
  const configuredX = svgOptionalShapeLength(node, 'rx', 'x', styles), configuredY = svgOptionalShapeLength(node, 'ry', 'y', styles)
  // 保留无效旧形状的区域序号。
  if (configuredX !== null && configuredX < 0 || configuredY !== null && configuredY < 0) return ''
  const rx = Math.min(configuredX ?? configuredY ?? 0, w / 2), ry = Math.min(configuredY ?? configuredX ?? 0, h / 2)
  if (rx <= 0 || ry <= 0) return `M${x} ${y} L${x + w} ${y} L${x + w} ${y + h} L${x} ${y + h} Z`
  return [`M${x + rx} ${y}`, `L${x + w - rx} ${y}`, `A${rx} ${ry} 0 0 1 ${x + w} ${y + ry}`,
    `L${x + w} ${y + h - ry}`, `A${rx} ${ry} 0 0 1 ${x + w - rx} ${y + h}`,
    `L${x + rx} ${y + h}`, `A${rx} ${ry} 0 0 1 ${x} ${y + h - ry}`,
    `L${x} ${y + ry}`, `A${rx} ${ry} 0 0 1 ${x + rx} ${y}`, 'Z'].join(' ')
}

export function svgEllipsePath(x: number, y: number, rx: number, ry: number): string {
  return rx <= 0 || ry <= 0 ? '' : `M${x - rx} ${y} A${rx} ${ry} 0 1 0 ${x + rx} ${y} A${rx} ${ry} 0 1 0 ${x - rx} ${y} Z`
}

function shapePath(node: Element, tag: ShapeTag, styles?: SvgStyles): string | null {
  if (tag === 'path') return node.getAttribute('d') || ''
  if (tag === 'rect') return rectPath(node, styles)
  if (tag === 'polygon' || tag === 'polyline') {
    const points = node.getAttribute('points') || ''
    return polygonPath(points) ?? (tag === 'polygon' && points.split(/[\s,]+/).length >= 4 ? '' : null)
  }
  const x = svgShapeLength(node, 'cx', 'x', styles), y = svgShapeLength(node, 'cy', 'y', styles)
  const rx = svgShapeLength(node, tag === 'circle' ? 'r' : 'rx', tag === 'circle' ? 'radius' : 'x', styles)
  const ry = tag === 'circle' ? rx : svgShapeLength(node, 'ry', 'y', styles)
  return svgEllipsePath(x, y, rx, ry) || null
}

function paintRule(node: Element, property: 'fill-rule' | 'clip-rule', styles?: SvgStyles): SvgShape['fillRule'] {
  for (let current: Element | null = node; current; current = current.parentElement) {
    const value = paintValue(current, property, styles)
    if (value === 'nonzero' || value === 'evenodd') return value
    if (value === 'initial') return 'nonzero'
  }
  return 'nonzero'
}

export function readSvgShapes(root: SVGSVGElement, styles?: SvgStyles, rule: 'fill-rule' | 'clip-rule' = 'fill-rule'): SvgShape[] {
  const result: SvgShape[] = []
  for (const tag of tags) {
    for (const node of Array.from(root.getElementsByTagName(tag))) {
      if (!isVisibleSvgShape(node, styles) || rule === 'fill-rule' && tag === 'polyline' && !hasPolylineFill(node, styles)) continue
      const transform = readSvgTransform(node, styles)
      if (!transform.visible) continue
      const path = shapePath(node, tag, styles)
      if (path !== null) result.push({ node, path, transform, fillRule: paintRule(node, rule, styles) })
    }
  }
  return result
}
