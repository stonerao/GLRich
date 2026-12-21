import * as THREE from 'three'

type ReferenceSize = [number, number]
const numberPattern = /^([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)([a-z%]*)$/i

function valueParts(raw: string): [number, string] {
  const match = raw.match(numberPattern)
  if (!match || !Number.isFinite(Number(match[1]))) throw new Error(`SVG CSS 变换数值无效：${raw}`)
  return [Number(match[1]), match[2].toLowerCase()]
}

function scalar(raw: string, percentage = false): number {
  const [value, unit] = valueParts(raw)
  if (!unit) return value
  if (percentage && unit === '%') return value / 100
  throw new Error(`SVG CSS 变换数值不支持单位：${raw}`)
}

export function cssLength(raw: string, reference: number, allowUnitless = false): number {
  const [value, unit] = valueParts(raw)
  const factors: Record<string, number> = { px: 1, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, q: 96 / 101.6, pt: 96 / 72, pc: 16, '%': reference / 100 }
  if (!unit && (value === 0 || allowUnitless)) return value
  if (!Object.hasOwn(factors, unit)) throw new Error(`SVG CSS 变换长度不支持单位：${raw}`)
  const result = value * factors[unit]
  if (!Number.isFinite(result)) throw new Error('SVG CSS 变换长度超出范围')
  return result
}

function angle(raw: string): number {
  const [value, unit] = valueParts(raw)
  const factors: Record<string, number> = { deg: Math.PI / 180, grad: Math.PI / 200, rad: 1, turn: Math.PI * 2 }
  if (!unit && value === 0) return 0
  if (!Object.hasOwn(factors, unit)) throw new Error(`SVG CSS 变换角度不支持单位：${raw}`)
  return value * factors[unit]
}

function position(raw: string, axis: 'x' | 'y', size: number, allowUnitless: boolean): number {
  const words: Record<string, number> = axis === 'x' ? { left: 0, center: 0.5, right: 1 } : { top: 0, center: 0.5, bottom: 1 }
  if (Object.hasOwn(words, raw)) return words[raw] * size
  return cssLength(raw, size, allowUnitless)
}

export function cssTransformOrigin(raw: string, reference: ReferenceSize, allowUnitless = false): [number, number] {
  const parts = raw.trim().toLowerCase().split(/\s+/)
  if (parts.length > 3 || !parts[0]) throw new Error(`SVG CSS 变换原点无效：${raw}`)
  if (parts.length === 3 && cssLength(parts.pop()!, 0, allowUnitless) !== 0) throw new Error('SVG CSS 三维变换原点暂不支持')
  let [x, y] = parts
  if (!y) { if (x === 'top' || x === 'bottom') { y = x; x = 'center' } else y = 'center' }
  else if (x === 'top' || x === 'bottom' || y === 'left' || y === 'right') [x, y] = [y, x]
  return [position(x, 'x', reference[0], allowUnitless), position(y, 'y', reference[1], allowUnitless)]
}

export function withCssTransformOrigin(matrix: THREE.Matrix3, raw: string, reference: ReferenceSize, allowUnitless = false): THREE.Matrix3 {
  const [x, y] = cssTransformOrigin(raw, reference, allowUnitless)
  return new THREE.Matrix3().makeTranslation(x, y).multiply(matrix).multiply(new THREE.Matrix3().makeTranslation(-x, -y))
}

export function parseCssTransform(raw: string, reference: ReferenceSize): THREE.Matrix3 {
  const text = raw.trim(), result = new THREE.Matrix3()
  if (['none', 'initial', 'unset'].includes(text.toLowerCase())) return result
  const pattern = /([a-zA-Z][a-zA-Z0-9]*)\s*\(([^()]*)\)/gy
  let index = 0, count = 0
  while (index < text.length) {
    while (/\s/.test(text[index] || '') && index < text.length) index++
    if (index === text.length) break
    pattern.lastIndex = index
    const match = pattern.exec(text)
    if (!match) throw new Error(`SVG CSS 变换无法解析：${raw}`)
    const body = match[2].trim()
    if (!body || /^,|,\s*,|,$/.test(body)) throw new Error(`SVG CSS 变换参数无效：${raw}`)
    const args = body.split(/[\s,]+/), name = match[1].toLowerCase(), operation = new THREE.Matrix3()
    if (name === 'matrix' && args.length === 6) {
      const [a, b, c, d, e, f] = args.map(value => scalar(value))
      operation.set(a, c, e, b, d, f, 0, 0, 1)
    } else if (name === 'translate' && (args.length === 1 || args.length === 2)) {
      operation.makeTranslation(cssLength(args[0], reference[0]), args[1] ? cssLength(args[1], reference[1]) : 0)
    } else if (name === 'translatex' && args.length === 1) operation.makeTranslation(cssLength(args[0], reference[0]), 0)
    else if (name === 'translatey' && args.length === 1) operation.makeTranslation(0, cssLength(args[0], reference[1]))
    else if (name === 'scale' && (args.length === 1 || args.length === 2)) {
      const x = scalar(args[0], true), y = args[1] ? scalar(args[1], true) : x
      operation.makeScale(x, y)
    } else if (name === 'scalex' && args.length === 1) operation.makeScale(scalar(args[0], true), 1)
    else if (name === 'scaley' && args.length === 1) operation.makeScale(1, scalar(args[0], true))
    else if ((name === 'rotate' || name === 'rotatez') && args.length === 1) operation.makeRotation(angle(args[0]))
    else if (name === 'skewx' && args.length === 1) operation.set(1, Math.tan(angle(args[0])), 0, 0, 1, 0, 0, 0, 1)
    else if (name === 'skewy' && args.length === 1) operation.set(1, 0, 0, Math.tan(angle(args[0])), 1, 0, 0, 0, 1)
    else if (name === 'skew' && (args.length === 1 || args.length === 2)) operation.set(1, Math.tan(angle(args[0])), 0, args[1] ? Math.tan(angle(args[1])) : 0, 1, 0, 0, 0, 1)
    else throw new Error(`SVG CSS 变换不支持：${match[1]}`)
    result.multiply(operation); index = pattern.lastIndex; count++
  }
  if (!count || !result.elements.every(Number.isFinite)) throw new Error(`SVG CSS 变换无效：${raw}`)
  return result
}
