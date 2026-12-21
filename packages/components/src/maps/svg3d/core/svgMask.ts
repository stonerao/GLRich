import { Color } from 'three'
import type { MultiPolygon } from 'polygon-clipping'
import { cssLength } from './cssTransform.js'
import { isVisibleSvgShape } from './svgInstances.js'
import type { SvgShape } from './svgShape.js'
import { splitSvgMask, inheritedSvgStyle, svgStyleValue, type SvgStyles } from './svgStyles.js'
import { svgStrokeStyle } from './svgStroke.js'
import { subtractSvgPolygons, unionSvgPolygons } from './geometry/svgPolygons.js'

export type SvgMaskMode = 'alpha' | 'luminance'
export interface SvgMaskReference { mask: Element | null; mode: SvgMaskMode }

function maskProperty(node: Element, styles: SvgStyles, name: 'mask-image' | 'mask-mode'): string {
  const attribute = splitSvgMask(node.getAttribute('mask') || '')
  const value = svgStyleValue(node, styles, name) || (name === 'mask-image' ? attribute.image : attribute.mode)
  if (value.toLowerCase() === 'inherit') return node.parentElement ? maskProperty(node.parentElement, styles, name) : ''
  return value
}

export function readSvgMask(node: Element, elements: Map<string, Element>, styles: SvgStyles): SvgMaskReference | undefined {
  const image = maskProperty(node, styles, 'mask-image')
  const match = /^url\(\s*(['"]?)#([^'"\s)]+)\1\s*\)$/i.exec(image.trim())
  if (!match) return
  const target = elements.get(match[2]), mask = target?.localName.toLowerCase() === 'mask' ? target : null
  const mode = maskProperty(node, styles, 'mask-mode').toLowerCase()
  if (mode === 'alpha' || mode === 'luminance') return { mask, mode }
  if (mode && !['match-source', 'initial', 'unset'].includes(mode)) return
  return { mask, mode: mask && svgStyleValue(mask, styles, 'mask-type').toLowerCase() === 'alpha' ? 'alpha' : 'luminance' }
}

export function svgMaskRegion(definition: Element, size: [number, number], styles: SvgStyles): MultiPolygon | undefined {
  const length = (name: string, axis: 0 | 1, fallback: string) => cssLength(svgStyleValue(definition, styles, name) || fallback, size[axis], true)
  try {
    const x = length('x', 0, '-10%'), y = -length('y', 1, '-10%')
    const width = length('width', 0, '120%'), height = length('height', 1, '120%')
    if (width <= 0 || height <= 0) return []
    return [[[[x, y], [x + width, y], [x + width, y - height], [x, y - height], [x, y]]]]
  } catch { return undefined }
}

const maskInheritedPaint: Record<string, string> = { fill: 'black', 'fill-opacity': '1', 'fill-rule': 'nonzero', color: 'black', stroke: 'none',
  'stroke-opacity': '1', 'stroke-width': '1', 'stroke-linecap': 'butt', 'stroke-linejoin': 'miter', 'stroke-miterlimit': '4', visibility: 'visible' }

export function preserveMaskPaint(definition: Element, viewportGroup: Element, styles: SvgStyles): void {
  for (const [name, value] of Object.entries(maskInheritedPaint)) styles.override(viewportGroup, name, inheritedSvgStyle(definition, styles, name, value))
}

function opacityValue(raw: string): number | undefined {
  if (!/^[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?%?$/i.test(raw)) return
  const value = raw.endsWith('%') ? Number(raw.slice(0, -1)) / 100 : Number(raw)
  if (Number.isFinite(value)) return Math.min(1, Math.max(0, value))
}

function elementOpacity(node: Element, styles: SvgStyles): number | undefined {
  const raw = svgStyleValue(node, styles, 'opacity').toLowerCase()
  if (raw === 'inherit') return node.parentElement ? elementOpacity(node.parentElement, styles) : 1
  return !raw || raw === 'initial' || raw === 'unset' ? 1 : opacityValue(raw)
}

function opacityChain(node: Element, styles: SvgStyles): 0 | 1 | undefined {
  let binary = true
  for (let current: Element | null = node; current; current = current.parentElement) {
    const opacity = elementOpacity(current, styles)
    if (opacity === 0) return 0
    const filter = svgStyleValue(current, styles, 'filter').toLowerCase(), blend = svgStyleValue(current, styles, 'mix-blend-mode').toLowerCase()
    if (opacity !== 1 || (filter && !['none', 'initial', 'unset'].includes(filter)) || (blend && !['normal', 'initial', 'unset'].includes(blend))) binary = false
  }
  return binary ? 1 : undefined
}

type MaskPaint = 'white' | 'black' | 'transparent'

function maskColor(raw: string, mode: SvgMaskMode, style: CSSStyleDeclaration): MaskPaint | undefined {
  if (raw.toLowerCase() === 'none') return 'transparent'
  style.color = ''
  style.color = raw
  const color = style.color.toLowerCase()
  if (!color) return
  if (color === 'transparent') return 'transparent'
  if (Object.hasOwn(Color.NAMES, color)) {
    const rgb = Color.NAMES[color]
    return mode === 'alpha' || rgb === 0xffffff ? 'white' : rgb === 0 ? 'black' : undefined
  }
  const match = /^rgba?\(([^)]+)\)$/.exec(color)
  if (!match) return
  const [red, green, blue, alpha = '1'] = match[1].trim().split(/[,/\s]+/)
  if (!blue) return
  const opacity = opacityValue(alpha)
  if (opacity === 0) return 'transparent'
  if (opacity !== 1) return
  if (mode === 'alpha') return 'white'
  const channels = [red, green, blue].map(value => value.endsWith('%') ? Number(value.slice(0, -1)) / 100 : Number(value) / 255)
  if (channels.every(value => value === 1)) return 'white'
  if (channels.every(value => value === 0)) return 'black'
}

export function resolveMaskPaint(root: SVGSVGElement, members: SvgShape[], mode: SvgMaskMode, styles: SvgStyles, polygons: (shape: SvgShape) => MultiPolygon): MultiPolygon | undefined {
  const nodes = Array.from(root.querySelectorAll('*')), order = new Map(nodes.map((node, index) => [node, index]))
  const unsupported = new Set(['image', 'text', 'foreignobject', 'switch', 'line', 'use'])
  if (nodes.some(node => unsupported.has(node.localName.toLowerCase()) && isVisibleSvgShape(node, styles) && opacityChain(node, styles) !== 0)) return
  const colorStyle = (root.ownerDocument.createElementNS('http://www.w3.org/1999/xhtml', 'span') as HTMLElement).style
  let visible: MultiPolygon = []
  // readSvgShapes 按形状类型保留旧地图编号，遮罩必须恢复 SVG 的绘制顺序。
  const painted = [...members].sort((left, right) => order.get(left.node)! - order.get(right.node)!)
  for (const item of painted) {
    const { node } = item, opacity = opacityChain(node, styles)
    if (opacity === 0) continue
    const coverage = polygons(item)
    if (!coverage.length) continue
    if (opacity !== 1) return
    const strokeOpacity = opacityValue(inheritedSvgStyle(node, styles, 'stroke-opacity', '1'))
    if (strokeOpacity !== 0 && svgStrokeStyle(node, styles)) return
    const fillOpacity = opacityValue(inheritedSvgStyle(node, styles, 'fill-opacity', '1'))
    if (fillOpacity === 0) continue
    const fill = inheritedSvgStyle(node, styles, 'fill', 'black')
    const paint = maskColor(fill.toLowerCase() === 'currentcolor' ? inheritedSvgStyle(node, styles, 'color', 'black') : fill, mode, colorStyle)
    if (paint === 'transparent') continue
    if (!paint || fillOpacity !== 1) return
    visible = paint === 'white' ? unionSvgPolygons([...visible, ...coverage]) : subtractSvgPolygons(visible, coverage)
  }
  return visible
}
