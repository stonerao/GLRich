/**
 * @typedef {Object} ComponentConfigField
 * @property {string} key
 * @property {string} type
 * @property {string} [label]
 * @property {unknown} [default]
 * @property {string} [description]
 * @property {number} [min]
 * @property {number} [max]
 * @property {number} [step]
 * @property {boolean} [required]
 * @property {(value: unknown, data: Record<string, unknown>) => boolean | string | null | undefined} [validator]
 * @property {Array<{label: string, value: unknown}>} [options]
 */

/**
 * @typedef {Object} ComponentMethodParameter
 * @property {string} name
 * @property {string} type
 * @property {string} [title]
 * @property {boolean} [required]
 * @property {unknown} [default]
 * @property {string} [description]
 */

/**
 * @typedef {Object} ComponentMethodMetadata
 * @property {string} name
 * @property {string} [title]
 * @property {string} [description]
 * @property {ComponentMethodParameter[]} [params]
 */

/**
 * @typedef {Object} ComponentEventMetadata
 * @property {string} name
 * @property {string} [title]
 * @property {string} [description]
 * @property {string} [source]
 * @property {Record<string, unknown> | null} [payloadSchema]
 */

/**
 * 编辑器兼容描述，不包含运行时 registered 或动态 canAdd 结论。
 * @typedef {Object} ComponentMetadata
 * @property {string} displayName
 * @property {string} description
 * @property {string} icon
 * @property {string} category
 * @property {Record<string, unknown>} defaultConfig
 * @property {ComponentConfigField[]} [configSchema]
 * @property {ComponentMethodMetadata[]} [methods]
 * @property {string[]} [events] 旧版方法名列表，不等同于组件发出的事件。
 * @property {ComponentEventMetadata[]} [eventDefinitions]
 */

/**
 * 仅用于发现能力，不包含配置快照、运行时状态或添加权限。
 * @typedef {Object} ComponentSummary
 * @property {string} type
 * @property {string} displayName
 * @property {string} description
 * @property {string} category
 * @property {string[]} methods
 */

export {};
