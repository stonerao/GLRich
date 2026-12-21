import { findComponent } from '../catalog/index.js'
import { datasetHeaderCount } from '../document/rows.js'

const cloneDeep = structuredClone


export type DataTransformOperator =
  | 'EQ'
  | 'NE'
  | 'CONTAINS'
  | 'NOT_CONTAINS'
  | 'GT'
  | 'GTE'
  | 'LT'
  | 'LTE'
  | 'EMPTY'
  | 'NOT_EMPTY'

export type DataTransformSortDirection = 'ASC' | 'DESC'
export type DataTransformOutputMode = 'auto' | 'dataset' | 'array' | 'values'

const unitConversions = {
  'm-to-km': [0.001, 0], 'km-to-m': [1000, 0],
  's-to-ms': [1000, 0], 'ms-to-s': [0.001, 0],
  'c-to-f': [1.8, 32], 'f-to-c': [5 / 9, -32 * 5 / 9],
  'ratio-to-percent': [100, 0]
} as const
export type DataTransformCoercion = 'number' | 'text' | 'boolean' | keyof typeof unitConversions

export function coerceDataValue(value: unknown, operation?: DataTransformCoercion): unknown {
  if (!operation) return value
  if (value == null || typeof value === 'string' && !value.trim()) return null
  if (operation === 'text') return String(value)
  if (operation === 'boolean') {
    if (value === true || value === 1 || value === '1' || value === 'true') return true
    if (value === false || value === 0 || value === '0' || value === 'false') return false
    return null
  }
  const number = typeof value === 'number' || typeof value === 'string' ? Number(value) : NaN
  if (!Number.isFinite(number)) return null
  if (operation === 'number') return number
  const coefficients = Object.hasOwn(unitConversions, operation) ? unitConversions[operation] : undefined
  const converted = coefficients ? number * coefficients[0] + coefficients[1] : NaN
  return Number.isFinite(converted) ? converted : null
}

export interface DataTransformFilterRule {
  field: string
  operator: DataTransformOperator
  value?: any
}

export interface DataTransformSortRule {
  field: string
  direction: DataTransformSortDirection
}

export interface DataTransformFieldMappingItem {
  target: string
  source: string
  label?: string
  operation?: DataTransformCoercion
  fallback?: unknown
}

export interface DataTransformTemplateBindingItem {
  target: string
  source: string
  label?: string
  prefix?: string
  suffix?: string
  fallback?: any
  valueMode?: 'typed'
  operation?: DataTransformCoercion
}

export interface DataTransformTemplateBindingConfig {
  enabled?: boolean
  sourcePath?: string
  template?: any
  bindings?: DataTransformTemplateBindingItem[]
  aiPrompt?: string
}

export interface DataTransformConfig {
  enabled?: boolean
  applyToStatic?: boolean
  extractPath?: string
  filters?: DataTransformFilterRule[]
  sort?: DataTransformSortRule[]
  limit?: number | null
  fieldMapping?: DataTransformFieldMappingItem[]
  outputMode?: DataTransformOutputMode
  templateBinding?: DataTransformTemplateBindingConfig
}

export interface DataTransformApplyOptions {
  outputMode?: DataTransformOutputMode
}

export interface DataRowsInfo {
  rows: any[]
  isDataset: boolean
  dimensions: string[]
  raw: any
}

export interface DataTransformTemplateTarget {
  target: string
  label: string
  value: any
}

export interface DataTransformSourceField {
  path: string
  label: string
  value: any
}

export function getValueByPath(source: any, path?: string) {
  const normalizedPath = String(path || '').trim()
  if (!normalizedPath) return source

  return normalizedPath
    .replace(/^\[(\d+)\]/, '$1')
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .reduce((result, key) => {
      if (result === undefined || result === null) return undefined
      return result[key]
    }, source)
}

export function getRowsInfo(value: any): DataRowsInfo {
  if (value && typeof value === 'object' && Array.isArray(value.source)) {
    const headerCount = datasetHeaderCount(value)
    const first = value.source.find((item: any, index: number) => index >= headerCount && Array.isArray(item))
    let dimensions: string[] = []
    if (Array.isArray(value.dimensions) && value.dimensions.length) {
      dimensions = value.dimensions.map((item: any, index: number) => item && typeof item === 'object' ? String(item.name ?? item.key ?? index) : String(item))
    } else if (headerCount === 1 && Array.isArray(value.source[0])) {
      dimensions = value.source[0].map((item: any) => item == null ? '' : String(item))
    } else if (Array.isArray(first)) {
      dimensions = first.map((_: any, index: number) => String(index))
    }
    return {
      rows: value.source.slice(headerCount),
      isDataset: true,
      dimensions,
      raw: value
    }
  }

  if (Array.isArray(value)) {
    return {
      rows: value,
      isDataset: false,
      dimensions: [],
      raw: value
    }
  }

  return {
    rows: value === undefined || value === null ? [] : [value],
    isDataset: false,
    dimensions: [],
    raw: value
  }
}

export function collectFieldNames(rows: any[], dimensions: string[] = []) {
  const fieldSet = new Set<string>()
  dimensions.forEach(item => {
    if (item) fieldSet.add(String(item))
  })

  rows.slice(0, 20).forEach(row => {
    if (row && typeof row === 'object' && !Array.isArray(row)) {
      Object.keys(row).forEach(key => fieldSet.add(key))
    }
  })

  return Array.from(fieldSet)
}

export function buildDataPathOptions(response: any) {
  const options: Array<{ label: string; value: string }> = []
  const visited = new WeakSet<object>()

  const visit = (value: any, path: string, depth: number) => {
    if (value === undefined || value === null || depth > 4) return
    if (typeof value !== 'object') return
    if (visited.has(value)) return
    visited.add(value)

    if (path && (Array.isArray(value) || Array.isArray(value?.source))) {
      options.push({ label: path, value: path })
    }

    if (Array.isArray(value)) {
      const index = value.findIndex(item => item && typeof item === 'object')
      if (index !== -1) visit(value[index], `${path}[${index}]`, depth + 1)
      return
    }

    Object.keys(value).forEach(key => {
      const childPath = path ? `${path}.${key}` : key
      visit(value[key], childPath, depth + 1)
    })
  }

  visit(response, '', 0)
  return options
}

export function isDataTransformEnabled(config?: DataTransformConfig) {
  return !!config?.enabled || !!config?.templateBinding?.enabled
}

export function setValueByPath(target: any, path: string, value: any) {
  const keys = normalizePathKeys(path)
  if (!keys.length) return target

  let current = target
  keys.forEach((key, index) => {
    const isLast = index === keys.length - 1
    if (isLast) {
      current[key] = value
      return
    }

    const nextKey = keys[index + 1]
    if (current[key] === undefined || current[key] === null || typeof current[key] !== 'object') {
      current[key] = /^\d+$/.test(nextKey) ? [] : {}
    }
    current = current[key]
  })

  return target
}

export function collectTemplateBindingTargets(template: any): DataTransformTemplateTarget[] {
  const targets: DataTransformTemplateTarget[] = []
  const visited = new WeakSet<object>()

  const visit = (value: any, path: string, depth: number) => {
    if (!path && (value === undefined || value === null)) return
    if (depth > 8) return

    if (isBindableLeafValue(value)) {
      targets.push({
        target: path || '$',
        label: path ? createTemplateTargetLabel(path, template) : '结果值',
        value
      })
      return
    }

    if (!value || typeof value !== 'object') return
    if (visited.has(value)) return
    visited.add(value)

    if (Array.isArray(value)) {
      value.forEach((item, index) => {
        visit(item, path ? `${path}[${index}]` : `[${index}]`, depth + 1)
      })
      return
    }

    Object.keys(value).forEach(key => {
      visit(value[key], path ? `${path}.${key}` : key, depth + 1)
    })
  }

  visit(template, '', 0)
  return targets
}

export function collectSourceFieldOptions(source: any): DataTransformSourceField[] {
  const fields: DataTransformSourceField[] = []
  const visited = new WeakSet<object>()

  const visit = (value: any, path: string, depth: number) => {
    if (!path && (value === undefined || value === null)) return
    if (depth > 6) return

    if (path && isBindableLeafValue(value)) {
      fields.push({
        path,
        label: `${path}${formatPreviewValue(value)}`,
        value
      })
      return
    }

    if (!value || typeof value !== 'object') return
    if (visited.has(value)) return
    visited.add(value)

    if (Array.isArray(value)) {
      const index = value.findIndex(item => item !== undefined && item !== null)
      if (index !== -1) visit(value[index], `${path}[${index}]`, depth + 1)
      return
    }

    Object.keys(value).forEach(key => {
      visit(value[key], path ? `${path}.${key}` : key, depth + 1)
    })
  }

  visit(source, '', 0)
  return fields
}

export function resolveTemplateBindingSource(
  data: any, response: any, config?: DataTransformTemplateBindingConfig, { singleRow = false }: { singleRow?: boolean } = {}
) {
  const sourcePath = String(config?.sourcePath || '').trim()
  if (sourcePath) {
    const responseValue = getValueByPath(response, sourcePath)
    if (responseValue !== undefined) return normalizeTemplateSourceRoot(responseValue, singleRow)
    const dataValue = getValueByPath(data, sourcePath)
    if (dataValue !== undefined) return normalizeTemplateSourceRoot(dataValue, singleRow)
  }

  return normalizeTemplateSourceRoot(data, singleRow)
}

export function applyDataTransform(
  data: any,
  response: any,
  config?: DataTransformConfig,
  options: DataTransformApplyOptions = {}
) {
  if (!isDataTransformEnabled(config)) return data

  let transformedData = data

  if (config?.enabled) {
    transformedData = applyVisualDataTransform(data, response, config, { ...options, outputMode: config.outputMode ?? options.outputMode })
  }

  if (config?.templateBinding?.enabled) {
    transformedData = applyTemplateBinding(transformedData, response, config.templateBinding)
  }

  return transformedData
}

function applyVisualDataTransform(
  data: any,
  response: any,
  config: DataTransformConfig,
  options: DataTransformApplyOptions = {}
) {
  const selected = config.extractPath ? getValueByPath(response, config.extractPath) : data
  const rowsInfo = getRowsInfo(selected)
  let rows = rowsInfo.rows.map(row => cloneDeep(normalizeDataRow(row, rowsInfo.dimensions)))

  rows = applyFilterRules(rows, config.filters || [])
  rows = applySortRules(rows, config.sort || [])

  if (typeof config.limit === 'number' && config.limit > 0) {
    rows = rows.slice(0, config.limit)
  }

  const mappings = (config.fieldMapping || []).filter(item => item.target && (item.source || Object.hasOwn(item, 'fallback')))
  if (options.outputMode === 'values') {
    const mapping = mappings.find(item => item.target === '$')
    return mapping ? rows.map(row => readMappedValue(row, mapping)) : rows
  }

  if (mappings.length) {
    rows = rows.map(row => {
      return mappings.reduce<Record<string, any>>((result, item) => {
        result[item.target] = readMappedValue(row, item)
        return result
      }, {})
    })
  }

  const declaredDimensions = rowsInfo.isDataset && Array.isArray(rowsInfo.raw.dimensions) && rowsInfo.raw.dimensions.length ? cloneDeep(rowsInfo.raw.dimensions) : null
  const dimensions = mappings.length
    ? mappings.map(item => item.target)
    : declaredDimensions || (rowsInfo.dimensions.length ? rowsInfo.dimensions : collectFieldNames(rows))

  if (options.outputMode === 'dataset' || rowsInfo.isDataset && options.outputMode !== 'array') {
    return {
      ...(rowsInfo.isDataset && rowsInfo.raw && typeof rowsInfo.raw === 'object' ? rowsInfo.raw : {}),
      ...(rowsInfo.isDataset && rowsInfo.raw.source.length !== rowsInfo.rows.length ? { sourceHeader: false } : {}),
      dimensions,
      source: rows
    }
  }

  if (options.outputMode === 'array') {
    return rows
  }

  return mappings.length ? { dimensions, source: rows } : rows
}

function readMappedValue(row: any, mapping: DataTransformFieldMappingItem) {
  if (!mapping.source) return mapping.fallback
  const value = mapping.source === '$' && isBindableLeafValue(row) ? row : getValueByPath(row, mapping.source)
  const result = coerceDataValue(value, mapping.operation)
  return result == null && Object.hasOwn(mapping, 'fallback') ? mapping.fallback : result
}

export function applyComponentDataTransform(data: any, response: any, targetComponent: any) {
  const visualData = applyDataTransform(data, response, targetComponent?.request?.dataTransformConfig, {
    outputMode: resolveDataTransformOutputMode(targetComponent)
  })

  return targetComponent?.filter ? new Function('data', 'res', targetComponent.filter)(cloneDeep(visualData), cloneDeep(response)) : visualData
}

function applyTemplateBinding(data: any, response: any, config: DataTransformTemplateBindingConfig) {
  let output = cloneDeep(config.template !== undefined ? config.template : data ?? {})
  const sourceRoot = resolveTemplateBindingSource(data, response, config)
  const bindings = (config.bindings || []).filter(item => item.target && item.source)

  bindings.forEach(binding => {
    const readRoot = binding.valueMode === 'typed' && binding.source === '$' && typeof sourceRoot !== 'object'
    const value = readRoot ? sourceRoot : resolveBindingValue(sourceRoot, response, binding.source)
    const formatted = formatBindingValue(value, binding)
    if (binding.target === '$' && (output === null || typeof output !== 'object')) output = formatted
    else setValueByPath(output, binding.target, formatted)
  })

  return output
}

export function resolveDataTransformOutputMode(targetComponent: any): DataTransformOutputMode {
  const chartFrame = targetComponent?.chartConfig?.chartFrame || findComponent(targetComponent?.key || targetComponent?.chartConfig?.key)?.metadata.chartFrame
  if (chartFrame === 'echarts') return 'dataset'
  if (chartFrame === 'VChart') return 'array'
  return 'auto'
}

function applyFilterRules(rows: any[], filters: DataTransformFilterRule[]) {
  const validRules = filters.filter(item => item.field && item.operator)
  if (!validRules.length) return rows
  return rows.filter(row => validRules.every(rule => matchFilterRule(getValueByPath(row, rule.field), rule)))
}

function normalizeDataRow(row: any, dimensions: string[]) {
  if (!Array.isArray(row) || !dimensions.length) return row
  return dimensions.reduce<Record<string, any>>((result, field, index) => {
    result[field] = row[index]
    return result
  }, {})
}

function applySortRules(rows: any[], sortRules: DataTransformSortRule[]) {
  const validRules = sortRules.filter(item => item.field && item.direction)
  if (!validRules.length) return rows

  return [...rows].sort((a, b) => {
    for (const rule of validRules) {
      const left = getValueByPath(a, rule.field)
      const right = getValueByPath(b, rule.field)
      const compareResult = compareValue(left, right)
      if (compareResult !== 0) {
        return rule.direction === 'DESC' ? -compareResult : compareResult
      }
    }
    return 0
  })
}

function matchFilterRule(value: any, rule: DataTransformFilterRule) {
  const expected = rule.value
  switch (rule.operator) {
    case 'EQ':
      return String(value ?? '') === String(expected ?? '')
    case 'NE':
      return String(value ?? '') !== String(expected ?? '')
    case 'CONTAINS':
      return String(value ?? '').includes(String(expected ?? ''))
    case 'NOT_CONTAINS':
      return !String(value ?? '').includes(String(expected ?? ''))
    case 'GT':
      return Number(value) > Number(expected)
    case 'GTE':
      return Number(value) >= Number(expected)
    case 'LT':
      return Number(value) < Number(expected)
    case 'LTE':
      return Number(value) <= Number(expected)
    case 'EMPTY':
      return value === undefined || value === null || value === ''
    case 'NOT_EMPTY':
      return value !== undefined && value !== null && value !== ''
    default:
      return true
  }
}

function compareValue(left: any, right: any) {
  const leftNumber = Number(left)
  const rightNumber = Number(right)
  if (!Number.isNaN(leftNumber) && !Number.isNaN(rightNumber)) {
    return leftNumber - rightNumber
  }
  return String(left ?? '').localeCompare(String(right ?? ''), 'zh-CN')
}

function normalizePathKeys(path: string) {
  return String(path || '')
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean)
}

function normalizeTemplateSourceRoot(value: any, singleRow: boolean): any {
  if (Array.isArray(value)) {
    if (singleRow) return value.length === 1 ? value[0] : undefined
    return value.find(item => item && typeof item === 'object' && !Array.isArray(item)) ?? value[0] ?? {}
  }
  if (value && typeof value === 'object') {
    if (Array.isArray(value.source)) return normalizeTemplateSourceRoot(value.source, singleRow)
    if (Array.isArray(value.data)) return normalizeTemplateSourceRoot(value.data, singleRow)
    if (Array.isArray(value.rows)) return normalizeTemplateSourceRoot(value.rows, singleRow)
  }
  return singleRow ? value : value ?? {}
}

function resolveBindingValue(sourceRoot: any, response: any, source: string) {
  const localValue = getValueByPath(sourceRoot, source)
  if (localValue !== undefined) return localValue
  return getValueByPath(response, source)
}

function formatBindingValue(value: any, binding: DataTransformTemplateBindingItem) {
  if (binding.valueMode === 'typed') {
    const converted = coerceDataValue(value, binding.operation)
    if (!binding.prefix && !binding.suffix) return converted === undefined || converted === null || converted === '' ? binding.fallback ?? null : converted
    value = converted
  }
  const fallback = binding.fallback
  const nextValue = value === undefined || value === null || value === '' ? fallback : value
  if (nextValue === undefined || nextValue === null || nextValue === '') return ''
  if (typeof nextValue === 'object') {
    try {
      return JSON.stringify(nextValue)
    } catch (error) {
      return ''
    }
  }
  return `${binding.prefix || ''}${nextValue}${binding.suffix || ''}`
}

function isBindableLeafValue(value: any) {
  return value === null || ['string', 'number', 'boolean'].includes(typeof value)
}

function formatPreviewValue(value: any) {
  if (value === undefined || value === null || value === '') return ''
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return `：${text.length > 28 ? `${text.slice(0, 28)}...` : text}`
}

function createTemplateTargetLabel(path: string, template: any) {
  const rowMatch = path.match(/^rows\[(\d+)\]\.([^.\[]+)$/)
  if (rowMatch) {
    const rowIndex = Number(rowMatch[1])
    const key = rowMatch[2]
    const rowName = getValueByPath(template, `rows[${rowIndex}].name`) || `第 ${rowIndex + 1} 行`
    const columnLabel = findColumnLabel(template, key)
    return `${rowName} / ${columnLabel || key}`
  }

  const cardMatch = path.match(/^card\.([^.\[]+)$/)
  if (cardMatch) {
    const key = cardMatch[1]
    const labelMap: Record<string, string> = {
      label: '采集卡片 / 标题',
      value: '采集卡片 / 值',
      icon: '采集卡片 / 图标',
      image: '采集卡片 / 图片'
    }
    return labelMap[key] || `采集卡片 / ${key}`
  }

  return path
}

function findColumnLabel(template: any, key: string) {
  const columns = Array.isArray(template?.columns)
    ? template.columns
    : Array.isArray(template?.dimensions)
    ? template.dimensions
    : []
  const matched = columns.find((item: any) => {
    if (typeof item === 'string') return item === key
    return item?.key === key || item?.field === key || item?.dataIndex === key
  })
  if (!matched) return ''
  if (typeof matched === 'string') return matched
  return matched.label || matched.title || matched.name || matched.key || ''
}
