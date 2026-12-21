import type { GraphicalModelDetail, RequestConfigType } from './types.js'

export type AnyDataModelConfig = NonNullable<RequestConfigType['dataModelConfig']>

export const toFieldString = (v: any): string | undefined => {
  if (!v) return undefined
  if (typeof v === 'string') return v
  return v.field ?? v.fieldName ?? v.name
}

/**
 * 从 dataModelConfig / modelDetail 中推导 selectFields（与请求构建保持一致）
 */
export const extractSelectFields = (options: {
  config?: RequestConfigType['dataModelConfig']
  modelDetail?: GraphicalModelDetail | null
  override?: string[]
}): string[] => {
  const { config, modelDetail, override } = options
  if (override && override.length > 0) return override
  if (config?.selectFields && config.selectFields.length > 0) return config.selectFields

  const fields: string[] = []

  // 元数据驱动：encodeMapping
  if (config?.encodeMapping) {
    Object.values(config.encodeMapping).forEach((value: any) => {
      if (Array.isArray(value)) {
        value.forEach((v) => {
          const s = toFieldString(v)
          if (s) fields.push(s)
        })
      } else {
        const s = toFieldString(value)
        if (s) fields.push(s)
      }
    })
  }

  // 图形化建模：fieldMapping
  if (fields.length === 0 && config?.fieldMapping) {
    const { dimensions, metrics, series } = config.fieldMapping
    if (Array.isArray(dimensions) && dimensions.length > 0) {
      dimensions.forEach((v: any) => {
        const s = toFieldString(v)
        if (s) fields.push(s)
      })
    }
    if (Array.isArray(metrics) && metrics.length > 0) {
      metrics.forEach((v: any) => {
        const s = toFieldString(v)
        if (s) fields.push(s)
      })
    }
    if (series) {
      const s = toFieldString(series)
      if (s) fields.push(s)
    }
  }

  // 回退：模型详情字段
  if (fields.length === 0 && modelDetail?.fields) {
    const detailFields = Array.isArray(modelDetail.fields)
      ? (modelDetail.fields.map((item: any) => toFieldString(item)).filter(Boolean) as string[])
      : []
    fields.push(...detailFields)
  }

  // 去重
  return Array.from(new Set(fields))
}


