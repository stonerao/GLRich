import * as THREE from 'three'
import type { RegionData, SvgViewportClip } from './types.js'
import { parseCssTransform, withCssTransformOrigin } from './cssTransform.js'
import type { SvgStyles } from './svgStyles.js'

type SvgLinearTransform = [number, number, number, number]
type SvgViewBox = [number, number, number, number]

function parentSvg(node: Element): Element | null {
  let current = node.parentElement
  while (current && current.localName !== 'svg') current = current.parentElement
  return current
}

function viewBox(node: Element): SvgViewBox | null {
  const raw = node.getAttribute('viewBox')
  if (raw === null) return null
  const values = raw.trim().split(/[\s,]+/).map(Number)
  if (values.length !== 4 || !values.every(Number.isFinite)) throw new Error('SVG 视口的 viewBox 无效')
  return values as SvgViewBox
}

function length(node: Element, name: string, reference: number, fallback: number, geometryValue?: string): number {
  const raw = (geometryValue ?? node.getAttribute(name))?.trim()
  if (!raw || ['initial', 'unset'].includes(raw.toLowerCase()) || raw === 'auto' && (name === 'width' || name === 'height')) return fallback
  const match = raw.match(/^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)(%|px|in|cm|mm|q|pt|pc)?$/i)
  if (!match) throw new Error(`SVG 视口的 ${name} 无法解析：${raw}`)
  const value = Number(match[1]), unit = (match[2] || '').toLowerCase()
  const factors: Record<string, number> = { '': 1, px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6, pt: 96 / 72, pc: 16, '%': reference / 100 }
  const result = value * factors[unit]
  if (!Number.isFinite(result)) throw new Error(`SVG 视口的 ${name} 超出范围`)
  return result
}

function viewportSize(node: Element, styles?: SvgStyles): [number, number] {
  const box = viewBox(node)
  if (box) return [box[2], box[3]]
  const parent = parentSvg(node), reference = parent ? viewportSize(parent, styles) : [100, 100]
  return [length(node, 'width', reference[0], reference[0], styles?.css(node, 'width') || undefined), length(node, 'height', reference[1], reference[1], styles?.css(node, 'height') || undefined)]
}

export function svgViewportSize(node: Element, styles?: SvgStyles): [number, number] {
  const viewport = node.localName === 'svg' ? node : parentSvg(node)
  return viewport ? viewportSize(viewport, styles) : [100, 100]
}

export function svgViewportBox(node: Element, styles?: SvgStyles): SvgViewBox {
  const viewport = node.localName === 'svg' ? node : parentSvg(node)
  return (viewport && viewBox(viewport)) || [0, 0, ...svgViewportSize(node, styles)]
}

export function svgShapeLength(node: Element, name: string, axis: 'x' | 'y' | 'radius', styles?: SvgStyles): number {
  return svgOptionalShapeLength(node, name, axis, styles) ?? 0
}

export function svgOptionalShapeLength(node: Element, name: string, axis: 'x' | 'y' | 'radius', styles?: SvgStyles): number | null {
  const value = ((styles ? styles.css(node, name) : (node as SVGElement).style?.getPropertyValue(name)) || node.getAttribute(name) || '').trim()
  if (!value || ['auto', 'initial', 'unset'].includes(value.toLowerCase())) return null
  const viewport = parentSvg(node), [width, height] = viewport ? viewportSize(viewport, styles) : [100, 100]
  const reference = axis === 'x' ? width : axis === 'y' ? height : Math.hypot(width, height) / Math.SQRT2
  return length(node, name, reference, 0, value)
}

function viewportTransform(node: Element, parent: Element, styles?: SvgStyles): { matrix: THREE.Matrix3; visible: boolean; bounds: [number, number, number, number] } {
  const [parentWidth, parentHeight] = viewportSize(parent, styles)
  const x = length(node, 'x', parentWidth, 0, styles?.css(node, 'x') || undefined), y = length(node, 'y', parentHeight, 0, styles?.css(node, 'y') || undefined)
  const width = length(node, 'width', parentWidth, parentWidth, styles?.css(node, 'width') || undefined), height = length(node, 'height', parentHeight, parentHeight, styles?.css(node, 'height') || undefined)
  const box = viewBox(node), matrix = new THREE.Matrix3()
  const bounds: [number, number, number, number] = [x, y, width, height]
  if (width <= 0 || height <= 0 || box && (box[2] <= 0 || box[3] <= 0)) return { matrix, visible: false, bounds }
  if (!box) return { matrix: matrix.makeTranslation(x, y), visible: true, bounds }
  const [minX, minY, boxWidth, boxHeight] = box, parts = (node.getAttribute('preserveAspectRatio') || 'xMidYMid meet').trim().split(/\s+/)
  if (parts[0] === 'defer') parts.shift()
  let sx = width / boxWidth, sy = height / boxHeight, offsetX = 0, offsetY = 0
  if (parts[0] !== 'none') {
    const align = parts[0]?.match(/^x(Min|Mid|Max)Y(Min|Mid|Max)$/) || ['xMidYMid', 'Mid', 'Mid']
    const scale = parts[1] === 'slice' ? Math.max(sx, sy) : Math.min(sx, sy)
    const position: Record<string, number> = { Min: 0, Mid: 0.5, Max: 1 }
    sx = scale; sy = scale
    offsetX = (width - boxWidth * scale) * position[align[1]]
    offsetY = (height - boxHeight * scale) * position[align[2]]
  }
  if (![sx, sy, offsetX, offsetY].every(Number.isFinite)) throw new Error('SVG 视口尺寸超出范围')
  matrix.makeTranslation(x + offsetX, y + offsetY).multiply(new THREE.Matrix3().makeScale(sx, sy)).multiply(new THREE.Matrix3().makeTranslation(-minX, -minY))
  return { matrix, visible: true, bounds }
}

function overflow(node: Element, styles?: SvgStyles): string {
  const value = ((styles ? styles.css(node, 'overflow') : (node as SVGElement).style?.getPropertyValue('overflow')) || node.getAttribute('overflow') || '').trim().toLowerCase()
  if (value === 'inherit') return node.parentElement ? overflow(node.parentElement, styles) : 'visible'
  if (value === 'initial' || value === 'unset') return 'visible'
  return value || (node.localName === 'svg' && parentSvg(node) ? 'hidden' : 'visible')
}

function parseTransform(value: string): THREE.Matrix3 {
  const result = new THREE.Matrix3()
  const numbers = /[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g
  for (const match of value.matchAll(/([a-zA-Z]+)\s*\(([^)]*)\)/g)) {
    const args = (match[2].match(numbers) || []).map(Number)
    if (!args.every(Number.isFinite)) continue
    const operation = new THREE.Matrix3()
    if (match[1] === 'translate' && (args.length === 1 || args.length === 2)) {
      operation.makeTranslation(args[0], args[1] ?? 0)
    } else if (match[1] === 'scale' && (args.length === 1 || args.length === 2)) {
      operation.makeScale(args[0], args[1] ?? args[0])
    } else if (match[1] === 'rotate' && (args.length === 1 || args.length === 3)) {
      const x = args[1] ?? 0, y = args[2] ?? 0
      operation.makeTranslation(x, y).multiply(new THREE.Matrix3().makeRotation(args[0] * Math.PI / 180)).multiply(new THREE.Matrix3().makeTranslation(-x, -y))
    } else if (match[1] === 'skewX' && args.length === 1) {
      operation.set(1, Math.tan(args[0] * Math.PI / 180), 0, 0, 1, 0, 0, 0, 1)
    } else if (match[1] === 'skewY' && args.length === 1) {
      operation.set(1, 0, 0, Math.tan(args[0] * Math.PI / 180), 1, 0, 0, 0, 1)
    } else if (match[1] === 'matrix' && args.length === 6) {
      operation.set(args[0], args[2], args[4], args[1], args[3], args[5], 0, 0, 1)
    } else {
      continue
    }
    result.multiply(operation)
  }
  return result
}

function nodeTransform(node: Element, styles?: SvgStyles): THREE.Matrix3 | null {
  const style = (node as SVGElement).style
  const css = (styles ? styles.css(node, 'transform') : style?.getPropertyValue('transform'))?.trim(), attribute = node.getAttribute('transform')
  if (!css && !attribute) return null
  if (css && ['none', 'initial', 'unset'].includes(css.toLowerCase())) return new THREE.Matrix3()
  const cssOrigin = (styles ? styles.css(node, 'transform-origin') : style?.getPropertyValue('transform-origin'))?.trim()
  const origin = cssOrigin || node.getAttribute('transform-origin')?.trim()
  const box = ((styles ? styles.css(node, 'transform-box') : style?.getPropertyValue('transform-box'))?.trim() || node.getAttribute('transform-box')?.trim() || 'view-box').toLowerCase()
  if (box !== 'view-box' && box !== 'initial' && box !== 'unset') throw new Error(`SVG CSS transform-box 暂不支持：${box}`)
  const viewport = node.localName === 'svg' ? parentSvg(node) || node : parentSvg(node)
  const reference = viewport ? viewportSize(viewport, styles) : [100, 100] as [number, number]
  const matrix = css ? parseCssTransform(css, reference) : parseTransform(attribute!)
  const defaultOrigin = node.localName === 'svg' && (!parentSvg(node) || node.parentElement?.localName === 'foreignObject') ? '50% 50%' : '0 0'
  const resolvedOrigin = origin === 'initial' || origin === 'unset' ? '50% 50%' : origin || (css ? defaultOrigin : '')
  return resolvedOrigin ? withCssTransformOrigin(matrix, resolvedOrigin, reference, !cssOrigin && !!origin) : matrix
}

export function readSvgTransform(node: Element, styles?: SvgStyles): { translation: number[]; linear: SvgLinearTransform; visible: boolean; viewportClips: SvgViewportClip[] } {
  const transform = new THREE.Matrix3()
  const ancestors: Element[] = [], viewportClips: SvgViewportClip[] = []
  let current: Element | null = node
  while (current) { ancestors.unshift(current); current = current.parentElement }
  for (current of ancestors) {
    const value = nodeTransform(current, styles)
    if (value) transform.multiply(value)
    const parent = current.localName === 'svg' ? parentSvg(current) : null
    if (parent) {
      const viewport = viewportTransform(current, parent, styles)
      if (!viewport.visible) return { translation: [0, 0], linear: [1, 0, 0, 1], visible: false, viewportClips: [] }
      if (overflow(current, styles) !== 'visible') {
        const [a, b, , c, d, , e, f] = transform.elements, [x, y, width, height] = viewport.bounds
        viewportClips.push({ x, y, width, height, transform: [a, b, c, d, e, f] })
      }
      transform.multiply(viewport.matrix)
    }
  }
  const [a, b, , c, d, , x, y] = transform.elements
  return { translation: [x, y], linear: [a, b, c, d], visible: true, viewportClips }
}

// SVG 的 Y 轴向下，地图几何的 Y 轴向上。
export function svgRegionMatrix(region: Pick<RegionData, 'pathTransform' | 'pathTrans'>): THREE.Matrix3 {
  const [a, b, c, d] = region.pathTransform || [1, 0, 0, 1]
  return new THREE.Matrix3().set(a, -c, region.pathTrans?.[0] || 0, -b, d, -(region.pathTrans?.[1] || 0), 0, 0, 1)
}

export function transformSvgGeometry(geometry: THREE.BufferGeometry, region: RegionData): void {
  if (!region.pathTransform) return
  const [a, b, c, d] = region.pathTransform
  if (a === 1 && b === 0 && c === 0 && d === 1) return
  geometry.applyMatrix4(new THREE.Matrix4().set(a, -c, 0, 0, -b, d, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1))
  if (a * d - b * c >= 0) return

  // 镜像会翻转三角面，交换顶点使面朝向与变换后的法线一致。
  const index = geometry.getIndex()
  if (index) {
    for (let i = 0; i < index.count; i += 3) {
      const second = index.getX(i + 1)
      index.setX(i + 1, index.getX(i + 2))
      index.setX(i + 2, second)
    }
    index.needsUpdate = true
  } else {
    for (const attribute of Object.values(geometry.attributes)) {
      for (let i = 0; i < attribute.count; i += 3) {
        for (let component = 0; component < attribute.itemSize; component++) {
          const second = attribute.getComponent(i + 1, component)
          attribute.setComponent(i + 1, component, attribute.getComponent(i + 2, component))
          attribute.setComponent(i + 2, component, second)
        }
      }
      attribute.needsUpdate = true
    }
  }
}
