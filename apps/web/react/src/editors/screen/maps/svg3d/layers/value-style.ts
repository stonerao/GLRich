import { analysisNumeric, record } from '@w3d/screen-core'
import { parseColorString } from '../core/geometry/materialFactory'
import type { DataPoint } from './types'

function bound(value: unknown): number | null {
  if (value == null || typeof value === 'string' && value.trim().toLowerCase() === 'auto') return null
  const result = analysisNumeric(value)
  if (result === null) throw Error('值域上下限需要填写数字或 auto')
  return result
}

export function validateValueRange(value: unknown): void {
  const range = record(value)
  if (range.setRange !== true) return
  const min = bound(range.min), max = bound(range.max)
  if (min !== null && max !== null && min > max) throw Error('值域最小值不能大于最大值')
  if (!Array.isArray(range.color) || !range.color.length || range.color.some(color => typeof color !== 'string' || !color.trim())) throw Error('数值着色至少需要一种颜色')
}

function ratio(value: number | null, min: number, max: number): number | null {
  if (value === null) return null
  return min === max ? .5 : Math.max(0, Math.min(1, (value - min) / (max - min)))
}

export function valueAppearance(points: readonly DataPoint[], hasMeasure: boolean, scalePattern: boolean, valueRange: unknown, opacity: number) {
  const range = record(valueRange)
  validateValueRange(range)
  const values = hasMeasure ? points.flatMap(point => point.value === null ? [] : [point.value]) : []
  if (!values.length) return { size: (_value: number | null) => 1, color: (_value: number | null) => undefined }
  let minimum = Infinity, maximum = -Infinity
  for (const value of values) { minimum = Math.min(minimum, value); maximum = Math.max(maximum, value) }
  const min = range.setRange === true ? bound(range.min) : null, max = range.setRange === true ? bound(range.max) : null
  const colorMin = min ?? Math.min(minimum, max ?? minimum), colorMax = max ?? Math.max(maximum, min ?? maximum)
  const colors = range.setRange === true ? (range.color as string[]).map(color => parseColorString(color, opacity)) : []
  return {
    size(value: number | null) {
      const amount = ratio(value, minimum, maximum)
      return scalePattern && amount !== null ? .5 + amount : 1
    },
    color(value: number | null) {
      const amount = ratio(value, colorMin, colorMax)
      if (amount === null || !colors.length) return undefined
      const position = amount * (colors.length - 1), index = Math.floor(position), next = Math.min(index + 1, colors.length - 1), progress = position - index
      return { color: colors[index].color.clone().lerp(colors[next].color, progress), opacity: colors[index].opacity + (colors[next].opacity - colors[index].opacity) * progress }
    }
  }
}
