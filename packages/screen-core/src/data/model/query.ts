import get from 'lodash/get.js'
import isPlainObject from 'lodash/isPlainObject.js'
import type { DataQueryRequest, Aggregation, FilterCondition, OrderBy, Pagination } from './types.js'
import type { GraphicalModelDetail } from './types.js'
import type { RequestConfigType } from './types.js'
import { extractSelectFields } from './fields.js'

export interface ParameterSourceContext {
  componentParams?: Record<string, any>
  triggerContext?: Record<string, any>
  sharedDataOverride?: Record<string, any>
  staticParams?: Record<string, any>
}

export interface BuildDataQueryPayloadOptions {
  sharedData?: Record<string, any>
  componentId: string
  modelId: string
  dataModelConfig?: RequestConfigType['dataModelConfig']
  modelDetail?: GraphicalModelDetail | null
  parameterSource?: ParameterSourceContext
  overrides?: {
    selectFields?: string[]
    filters?: FilterCondition[]
    orderBy?: OrderBy[]
    pagination?: Pagination
    parameters?: Record<string, any>
    fieldAliasMap?: Record<string, string>
    aggregations?: Aggregation[]
    groupBy?: string[]
    useCache?: boolean
    selectFieldsAlias?: Record<string, string>
  }
}

export interface BuildDataQueryPayloadResult {
  request: DataQueryRequest
  parameterMap: Record<string, any>
  selectFields: string[]
  debugInfo: Record<string, any>
}

type ComponentParamBinding =
  | string
  | {
      sourceKey: string
      transform?: string
      fallback?: any
    }

const runTransform = (value: any, transformExpression?: string, context?: Record<string, any>) => {
  if (!transformExpression) return value
  try {
    const fn = new Function('value', 'context', `return (${transformExpression})`)
    return fn(value, context)
  } catch (error) {
    console.warn('[buildDataQueryRequest] transform 执行失败:', error)
    return value
  }
}

const resolveComponentParamBindings = (
  bindings: Record<string, ComponentParamBinding> | undefined,
  sources: Record<string, any>,
  context: Record<string, any>,
  parameterMap: Record<string, any>,
  debugInfo: Record<string, any>
) => {
  if (!bindings) return

  Object.entries(bindings).forEach(([targetKey, binding]) => {
    const bindingConfig: ComponentParamBinding =
      typeof binding === 'string'
        ? {
            sourceKey: binding
          }
        : binding

    const rawValue = get(sources, bindingConfig.sourceKey)
    const resolvedValue =
      rawValue !== undefined ? runTransform(rawValue, bindingConfig.transform, context) : bindingConfig.fallback
    if (resolvedValue !== undefined) {
      parameterMap[targetKey] = resolvedValue
      debugInfo.componentParams[targetKey] = {
        sourceKey: bindingConfig.sourceKey,
        value: resolvedValue
      }
    }
  })
}

const resolveSharedDependencies = (
  dependencies:
    | Array<{
        componentId: string
        paths: string[]
        mapTo?: Record<string, string>
      }>
    | undefined,
  sharedSource: Record<string, any>,
  parameterMap: Record<string, any>,
  debugInfo: Record<string, any>
) => {
  if (!dependencies) return

  dependencies.forEach((dependency) => {
    const componentData = sharedSource[dependency.componentId]
    if (!componentData) return

    const values: Record<string, any> = {}

    if (dependency.mapTo && isPlainObject(dependency.mapTo)) {
      Object.entries(dependency.mapTo).forEach(([targetKey, path]) => {
        const value = get(componentData, path)
        if (value !== undefined) {
          values[targetKey] = value
        }
      })
    } else {
      dependency.paths.forEach((path) => {
        const value = get(componentData, path)
        if (value !== undefined) {
          const segments = path.split('.')
          const targetKey = segments[segments.length - 1] || path
          values[targetKey] = value
        }
      })
    }

    Object.assign(parameterMap, values)
    if (Object.keys(values).length > 0) {
      debugInfo.sharedDependencies.push({
        componentId: dependency.componentId,
        values
      })
    }
  })
}

const mergeParameters = (
  base: Record<string, any> | undefined,
  additions: Record<string, any> | undefined
): Record<string, any> => {
  return {
    ...(base || {}),
    ...(additions || {})
  }
}

const sanitizeFilters = (filters?: FilterCondition[]) => {
  if (!filters) return undefined
  const result = filters.filter(
    (item) => item && typeof item.field === 'string' && item.field.trim().length > 0
  )
  return result.length > 0 ? result : undefined
}

const sanitizeOrderBy = (orders?: OrderBy[]) => {
  if (!orders) return undefined
  const result = orders.filter(
    (item) => item && typeof item.field === 'string' && item.field.trim().length > 0
  )
  return result.length > 0 ? result : undefined
}

const deriveSelectFields = (
  config: RequestConfigType['dataModelConfig'],
  modelDetail?: GraphicalModelDetail | null,
  override?: string[]
): string[] => {
  return extractSelectFields({ config, modelDetail, override })
}

export const buildDataQueryRequest = (options: BuildDataQueryPayloadOptions): BuildDataQueryPayloadResult => {
  if (!options.modelId) {
    throw new Error('modelId 不能为空')
  }


  const config = options.dataModelConfig || {}

  const componentParams = options.parameterSource?.componentParams || {}
  const triggerContext = options.parameterSource?.triggerContext || {}
  const sharedOverrides = options.parameterSource?.sharedDataOverride || {}
  const staticParams = options.parameterSource?.staticParams || {}

  const sharedDataSource = {
    ...(options.sharedData || {}),
    ...sharedOverrides
  }

  // 🚀 首先从 sqlParameterOptions 获取默认值
  const defaultParams: Record<string, any> = {}
  if (config.sqlParameterOptions && Array.isArray(config.sqlParameterOptions)) {
    config.sqlParameterOptions.forEach((param: any) => {
      if (param.name && param.defaultValue !== undefined && param.defaultValue !== null) {
        defaultParams[param.name] = param.defaultValue
      }
    })
  }
  // 🚀 合并顺序：默认值 < 用户配置的参数 < 静态参数
  const parameterMap: Record<string, any> = mergeParameters(mergeParameters(defaultParams, config.parameters), staticParams)

  const debugInfo: Record<string, any> = {
    componentId: options.componentId,
    componentParams: {},
    sharedDependencies: [],
    staticParams,
    overrides: options.overrides || {}
  }

  const componentParamSources = {
    ...componentParams,
    triggerContext
  }

  resolveComponentParamBindings(
    config.parameterBindings?.componentParams,
    componentParamSources,
    {
      componentParams,
      triggerContext
    },
    parameterMap,
    debugInfo
  )

  resolveSharedDependencies(
    config.parameterBindings?.sharedDependencies,
    sharedDataSource,
    parameterMap,
    debugInfo
  )

  if (config.parameterBindings?.staticParams) {
    Object.assign(parameterMap, config.parameterBindings.staticParams)
    debugInfo.staticParams = mergeParameters(debugInfo.staticParams, config.parameterBindings.staticParams)
  }

  const finalParameters = mergeParameters(parameterMap, options.overrides?.parameters)

  const selectFields = deriveSelectFields(config, options.modelDetail, options.overrides?.selectFields)

  const filters = sanitizeFilters(options.overrides?.filters || config.filters)
  const orderBy = sanitizeOrderBy(options.overrides?.orderBy || config.orderBy)
  const pagination = options.overrides?.pagination || config.pagination
  let aggregations = options.overrides?.aggregations || config.aggregations
  let groupBy = options.overrides?.groupBy || config.groupBy
  const isAggModel = (config as any).modelType === 'AGGREGATION'
  if (isAggModel && !aggregations && config?.fieldMapping?.metrics) {
    const list = (config.fieldMapping.metrics as any[]).map((m: any) => {
      const field = typeof m === 'string' ? m : m.field
      const func = typeof m === 'string' ? undefined : m.aggregation?.function
      if (!field || !func || func === 'NONE') return undefined
      const item: Aggregation = { field, function: func }
      return item
    }).filter(Boolean) as Aggregation[]
    aggregations = list.length > 0 ? list : undefined
  }
  if (isAggModel && !groupBy && config?.fieldMapping) {
    const list = [...(config.fieldMapping.dimensions || []), config.fieldMapping.series].map((d: any) => {
      const field = typeof d === 'string' ? d : d?.field
      return field
    }).filter((v) => typeof v === 'string' && v.trim().length > 0)
    groupBy = list.length > 0 ? Array.from(new Set(list)) : undefined
  }
  const fieldAliasMap = options.overrides?.fieldAliasMap || config.fieldAliasMap
  const selectFieldsAlias = options.overrides?.selectFieldsAlias || config.selectFieldsAlias

  const normalizedSelectFields = selectFields

  const filteredAliasMap = (() => {
    if (!fieldAliasMap || normalizedSelectFields.length === 0) return fieldAliasMap
    const set = new Set(normalizedSelectFields)
    const out: Record<string, string> = {}
    Object.entries(fieldAliasMap).forEach(([k, v]) => {
      if (set.has(k)) {
        const vv = String(v || '').trim()
        if (vv && !/^c\d+$/i.test(vv)) out[k] = vv
      }
    })
    return Object.keys(out).length > 0 ? out : undefined
  })()

  const filteredAggregations = (() => {
    if (!aggregations || normalizedSelectFields.length === 0) return aggregations
    const set = new Set(normalizedSelectFields)
    const out = aggregations.filter((item) => item && typeof item.field === 'string' && set.has(item.field))
    return out.length > 0 ? out : undefined
  })()

  const filteredGroupBy = (() => {
    if (!groupBy || normalizedSelectFields.length === 0) return groupBy
    const set = new Set(normalizedSelectFields)
    const out = groupBy.filter((f) => typeof f === 'string' && set.has(f))
    return out.length > 0 ? out : undefined
  })()

  const request: DataQueryRequest = {
    modelId: options.modelId,
    selectFields: normalizedSelectFields.length > 0 ? normalizedSelectFields : undefined,
    filters,
    orderBy,
    pagination,
    parameters: Object.keys(finalParameters).length > 0 ? finalParameters : undefined,
    fieldAliasMap: filteredAliasMap,
    aggregations: filteredAggregations,
    groupBy: filteredGroupBy,
    useCache: options.overrides?.useCache ?? config.useCache,
    selectFieldsAlias
  }

  return {
    request,
    parameterMap: finalParameters,
    selectFields,
    debugInfo
  }
}

