import { cssLength, cssTransformOrigin } from './cssTransform.js'
import { svgEllipsePath } from './svgShape.js'
import type { SvgShape } from './svgShape.js'

type ReferenceBox = 'fill-box' | 'stroke-box' | 'view-box'
type ShapeName = 'circle' | 'ellipse' | 'inset' | 'polygon' | 'rect' | 'xywh' | 'path'
type Size = [number, number]
type Sides<T> = [T, T, T, T]
type ClipPath = { path: string; fillRule: SvgShape['fillRule'] }

export interface CssClip {
  box: ReferenceBox
  shape: ShapeName | 'box'
  body: string
}

const boxes = new Map<string, ReferenceBox>([
  ['fill-box', 'fill-box'], ['stroke-box', 'stroke-box'], ['view-box', 'view-box'],
  ['content-box', 'fill-box'], ['padding-box', 'fill-box'], ['border-box', 'stroke-box'], ['margin-box', 'stroke-box']
])

export function readCssClip(raw: string): CssClip | undefined {
  const text = raw.trim(), box = boxes.get(text.toLowerCase())
  if (box) return { box, shape: 'box', body: '' }
  const match = /^(?:([a-z-]+)\s+)?(circle|ellipse|inset|polygon|rect|xywh|path)\(([\s\S]*)\)(?:\s+([a-z-]+))?$/i.exec(text)
  if (!match || match[1] && match[4]) return
  const reference = boxes.get((match[1] || match[4] || 'border-box').toLowerCase())
  if (reference) return { box: reference, shape: match[2].toLowerCase() as ShapeName, body: match[3].trim() }
}

const words = (input: string) => input.trim().split(/\s+/).filter(Boolean)

function expandSides<T>(items: T[]): Sides<T> {
  if (items.length < 1 || items.length > 4) throw Error('无效的裁剪边长')
  const [top, right = top, bottom = top, left = right] = items
  return [top, right, bottom, left]
}

function position(tokens: string[], [width, height]: Size): Size {
  if (!tokens.length) return [width / 2, height / 2]
  if (tokens.length <= 2) return cssTransformOrigin(tokens.join(' '), [width, height])
  if (tokens.length > 4) throw Error('无效的裁剪中心')
  const edges = new Map([['left', [0, 0]], ['right', [0, 1]], ['top', [1, 0]], ['bottom', [1, 1]]])
  const size = [width, height], found: (number | undefined)[] = [undefined, undefined]
  let centers = 0
  for (let index = 0; index < tokens.length; index++) {
    const word = tokens[index], side = edges.get(word)
    if (word === 'center') { centers++; continue }
    if (!side || found[side[0]] !== undefined) throw Error('无效的裁剪中心')
    const [axis, far] = side, next = tokens[index + 1]
    const offset = next !== undefined && next !== 'center' && !edges.has(next) ? cssLength(tokens[++index], size[axis]) : 0
    found[axis] = far ? size[axis] - offset : offset
  }
  if (found.filter(value => value !== undefined).length + centers !== 2) throw Error('无效的裁剪中心')
  return [found[0] ?? width / 2, found[1] ?? height / 2]
}

function radius(raw: string, reference: number, distances: number[]): number {
  if (raw === 'closest-side') return Math.min(...distances)
  if (raw === 'farthest-side') return Math.max(...distances)
  const value = cssLength(raw, reference)
  if (value < 0) throw Error('裁剪半径必须为非负数')
  return value
}

function ellipse(body: string, size: Size, circle: boolean): string {
  const tokens = words(body), at = tokens.indexOf('at'), radii = at < 0 ? tokens : tokens.slice(0, at), center = at < 0 ? [] : tokens.slice(at + 1)
  if (at >= 0 && !center.length || radii.length && radii.length !== (circle ? 1 : 2)) throw Error('无效的裁剪圆形参数')
  const [width, height] = size, [x, y] = position(center, size)
  const horizontal = [Math.abs(x), Math.abs(width - x)], vertical = [Math.abs(y), Math.abs(height - y)]
  if (circle) {
    const r = radius(radii[0] || 'closest-side', Math.hypot(width, height) / Math.SQRT2, [...horizontal, ...vertical])
    return svgEllipsePath(x, y, r, r)
  }
  return svgEllipsePath(x, y, radius(radii[0] || 'closest-side', width, horizontal), radius(radii[1] || 'closest-side', height, vertical))
}

function roundRect(x: number, y: number, width: number, height: number, round: string | undefined): string {
  if (!round) return width <= 0 || height <= 0 ? '' : `M${x} ${y} H${x + width} V${y + height} H${x} Z`
  const [horizontal, vertical = horizontal, ...extra] = round.split('/')
  if (extra.length) throw Error('无效的裁剪圆角')
  const horizontalRadii = expandSides(words(horizontal)).map(value => cssLength(value, Math.max(0, width)))
  const verticalRadii = expandSides(words(vertical)).map(value => cssLength(value, Math.max(0, height)))
  if ([...horizontalRadii, ...verticalRadii].some(value => value < 0)) throw Error('裁剪圆角必须为非负数')
  if (width <= 0 || height <= 0) return ''
  const factor = Math.min(1, width / (horizontalRadii[0] + horizontalRadii[1]), height / (verticalRadii[1] + verticalRadii[2]),
    width / (horizontalRadii[2] + horizontalRadii[3]), height / (verticalRadii[3] + verticalRadii[0]))
  const corners = horizontalRadii.map((value, index) => value && verticalRadii[index] ? [value * factor, verticalRadii[index] * factor] : [0, 0])
  const [[topLeftX, topLeftY], [topRightX, topRightY], [bottomRightX, bottomRightY], [bottomLeftX, bottomLeftY]] = corners
  const right = x + width, bottom = y + height
  const corner = (a: number, b: number, cx: number, cy: number) => `A${a} ${b} 0 0 1 ${cx} ${cy}`
  return [`M${x + topLeftX} ${y}`, `H${right - topRightX}`, corner(topRightX, topRightY, right, y + topRightY), `V${bottom - bottomRightY}`,
    corner(bottomRightX, bottomRightY, right - bottomRightX, bottom), `H${x + bottomLeftX}`, corner(bottomLeftX, bottomLeftY, x, bottom - bottomLeftY),
    `V${y + topLeftY}`, corner(topLeftX, topLeftY, x + topLeftX, y), 'Z'].join(' ')
}

function rectangle(shape: 'inset' | 'rect' | 'xywh', body: string, [width, height]: Size): string {
  const [geometry, rounding, ...extra] = body.split(/\bround\b/), sides = words(geometry)
  if (extra.length || rounding !== undefined && !rounding.trim() || shape !== 'inset' && sides.length !== 4) throw Error('无效的裁剪矩形参数')
  if (shape === 'inset') {
    const [top, right, bottom, left] = expandSides(sides).map((word, index) => cssLength(word, index % 2 ? width : height))
    return roundRect(left, top, width - left - right, height - top - bottom, rounding)
  }
  if (shape === 'rect') {
    const [top, right, bottom, left] = sides.map((word, index) => word === 'auto' ? [0, width, height, 0][index] : cssLength(word, index % 2 ? width : height))
    return roundRect(left, top, right - left, bottom - top, rounding)
  }
  const [x, y, w, h] = sides.map((word, index) => cssLength(word, index % 2 ? height : width))
  if (w < 0 || h < 0) throw Error('裁剪矩形尺寸必须为非负数')
  return roundRect(x, y, w, h, rounding)
}

function polygon(body: string, [width, height]: Size): ClipPath {
  const entries = body.split(',').map(part => part.trim())
  const fillRule = entries[0] === 'evenodd' ? 'evenodd' : 'nonzero'
  if (['evenodd', 'nonzero'].includes(entries[0])) entries.shift()
  if (entries.length < 3) throw Error('裁剪多边形至少需要三个顶点')
  const points = entries.map(entry => {
    const [x, y, ...extra] = words(entry)
    if (y === undefined || extra.length) throw Error('无效的裁剪多边形坐标')
    return `${cssLength(x, width)} ${cssLength(y, height)}`
  })
  return { path: 'M' + points.join(' L') + ' Z', fillRule }
}

function pathClip(body: string): ClipPath | undefined {
  const match = /^(?:(evenodd|nonzero)\s*,\s*)?("([^"\r\n\\]*)"|'([^'\r\n\\]*)')$/i.exec(body)
  if (match) return { path: match[3] ?? match[4], fillRule: match[1]?.toLowerCase() === 'evenodd' ? 'evenodd' : 'nonzero' }
}

export function resolveCssClip(clip: CssClip, size: Size): ClipPath | undefined {
  const { shape } = clip, body = clip.body.toLowerCase()
  if (shape === 'path') return pathClip(clip.body)
  try {
    if (shape === 'polygon') return polygon(body, size)
    const path = shape === 'box' ? roundRect(0, 0, ...size, undefined) : shape === 'circle' || shape === 'ellipse'
      ? ellipse(body, size, shape === 'circle') : rectangle(shape, body, size)
    return { path, fillRule: 'nonzero' }
  } catch { return undefined }
}
