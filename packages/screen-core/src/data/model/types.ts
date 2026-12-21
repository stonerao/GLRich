export interface FilterCondition {
  field: string
  operator: string
  value: any
  dataType?: 'VARCHAR' | 'INTEGER' | 'DECIMAL' | 'DATE' | 'DATETIME' | 'BOOLEAN'
  logic?: 'AND' | 'OR'
}

export interface OrderBy {
  field: string
  direction: 'ASC' | 'DESC'
  priority?: number
}

export interface Pagination {
  page: number
  pageSize: number
  countTotal?: boolean
  offset?: number
  limit?: number
}

export interface Aggregation {
  field: string
  function: 'SUM' | 'AVG' | 'COUNT' | 'MAX' | 'MIN' | 'COUNT_DISTINCT'
  alias?: string
}

export interface DataQueryRequest {
  modelId: string
  selectFields?: string[]
  filters?: FilterCondition[]
  orderBy?: OrderBy[]
  pagination?: Pagination
  parameters?: Record<string, any>
  fieldAliasMap?: Record<string, string>  // 🚀 新增：字段别名映射 { "原始字段名": "自定义别名" }
  groupBy?: string[]
  aggregations?: Aggregation[]
  useCache?: boolean
  selectFieldsAlias?: Record<string, string>
}

export interface ColumnMeta {
  field: string
  alias: string
  /** 兼容 rows 中的实际取值键；未指定时使用 field。 */
  rowKey?: string
  dataType: string
  fieldType: string
  formatPattern?: string
  aggregationType?: string
  sortable?: boolean
  filterable?: boolean
}

export interface FieldMetadata {
  originalField: string
  alias: string
  type: 'string' | 'number' | 'date' | 'boolean'
  unit?: string | null
  aggregation?: string | null
  description?: string | null
  format?: string | null
}

export interface StandardDataset {
  dimensions: string[]
  source: Array<Record<string, any>>
}

export interface PaginationInfo {
  page: number
  pageSize: number
  total: number | null
  totalPages: number | null
  hasPrevious?: boolean
  hasNext?: boolean
}

export interface DataQueryResponse {
  dataset: StandardDataset
  fieldMetadata: Record<string, FieldMetadata>
  pagination?: PaginationInfo
  // 兼容旧格式
  modelId?: string
  modelName?: string
  columns?: ColumnMeta[]
  rows?: Array<Record<string, any>>
  executeTime?: number
  updatedAt?: string
  cached?: boolean
}

export interface GraphicalModelDetail {
  modelId: string
  modelName?: string
  description?: string
  datasourceId?: string
  fields?: Array<Record<string, any>>
  relations?: Array<Record<string, any>>
  settings?: Record<string, any>
  [key: string]: any
}

export interface FieldConfig {
  field: string
  alias?: string
  valueMapping?: Record<string, string>
  aggregation?: {
    function: 'SUM' | 'AVG' | 'COUNT' | 'MAX' | 'MIN' | 'COUNT_DISTINCT' | 'NONE'
    unit?: string
    format?: 'number' | 'percent' | 'currency' | 'wan' | 'million' | 'ten_million' | 'hundred_million'
    decimals?: number
  }
  transform?: {
    type: 'escape' | 'unescape' | 'none'
  }
}

export interface RequestConfigType { dataModelConfig?: {
    // 数据模型ID
    modelId?: string
    modelName?: string
    datasourceType?: string
    datasourceId?: string
    // 参数绑定配置
    parameterBindings?: {
      // 组件特有参数映射
      componentParams?: Record<string, string | { sourceKey: string; transform?: string }>
      // 跨组件数据依赖
      sharedDependencies?: Array<{
        componentId: string
        // 路径，例如 data.value 或 event.payload
        paths: string[]
        // 目标参数映射
        mapTo?: Record<string, string>
      }>
      // 静态参数
      staticParams?: Record<string, any>
    }
    // 聚合配置
    aggregations?: Array<{
      field: string
      function: 'SUM' | 'AVG' | 'COUNT' | 'MAX' | 'MIN' | 'COUNT_DISTINCT'
      alias?: string
    }>
    // 分组字段
    groupBy?: string[]
    // 是否使用缓存
    useCache?: boolean
    // 选择字段（覆盖字段映射推导）
    selectFields?: string[]
    // 选择字段别名映射
    selectFieldsAlias?: Record<string, string>
    // 字段映射配置
    fieldMapping?: {
      dimensions: Array<string | FieldConfig>
      metrics: Array<string | FieldConfig>
      series?: string | FieldConfig
    }
    // 过滤条件
    filters?: Array<{
      field: string
      operator: string
      value: any
    }>
    // 排序
    orderBy?: Array<{
      field: string
      direction: 'ASC' | 'DESC'
    }>
    // 分页
    pagination?: {
      page: number
      pageSize: number
    }
    // 参数（用于动态参数替换）
    parameters?: Record<string, any>
    // SQL 模型：参数选项（用于限制允许传入的参数 key）
    sqlParameterOptions?: Array<{
      name: string
      type?: string
      defaultValue?: any
      description?: string
    }>
    // 字段别名映射
    fieldAliasMap?: Record<string, string>
    // 通用 Encode 映射 (元数据驱动)
    encodeMapping?: Record<string, string | string[]>
    // 数据模型类型（用于控制聚合/分组行为）
    modelType?: string
    // 刷新时间戳（用于强制触发数据刷新）
    refreshTimestamp?: number
    // 动态参数（用于事件传递的自定义参数）
    dynamicParams?: Record<string, any>
  } }
