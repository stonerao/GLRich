/** @typedef {'project' | 'public' | 'all'} AssetScope */

/**
 * @typedef {Object} AssetListQuery
 * @property {string} category
 * @property {string} projectId
 * @property {AssetScope} scope
 * @property {number} page
 * @property {number} pageSize
 * @property {string | null} [keyword]
 * @property {string | null} [path]
 */

/**
 * @typedef {Object} AssetRecord
 * @property {string | number} id
 * @property {string} name
 * @property {string} url
 * @property {string} category
 * @property {string | number} [resourceId]
 * @property {string} [type]
 * @property {string} [fileName]
 * @property {string} [thumbnail]
 * @property {number} [size]
 * @property {number} [createdAt]
 * @property {Record<string, unknown>} [metadata]
 */

/**
 * @typedef {Object} AssetPage
 * @property {AssetRecord[]} data
 * @property {number} [total]
 * @property {number} [page]
 * @property {number} [totalPages]
 */

/**
 * 结构化二进制接口，避免纯协议包依赖 DOM 的 Blob/File 类型。
 * @typedef {Object} AssetBinary
 * @property {number} size
 * @property {string} type
 * @property {() => Promise<ArrayBuffer>} arrayBuffer
 */

/**
 * @typedef {Object} AssetUploadRequest
 * @property {AssetBinary & {name: string}} file
 * @property {string} category
 * @property {string} name
 * @property {string} projectId
 * @property {AssetScope} scope
 * @property {string} [path]
 * @property {AssetBinary | null} [thumbnail]
 * @property {Record<string, unknown> | null} [modelInfo]
 */

/**
 * @typedef {{id: string | number, kind: 'model' | 'resource', projectId: string, scope: AssetScope}} AssetRemoveRequest
 * @typedef {{id: string | number, name: string, projectId: string, scope: AssetScope}} AssetRenameRequest
 */

/**
 * @typedef {{projectId: string, scope: 'project' | 'public', category: string}} AssetCapabilityQuery
 * @typedef {{canWrite: boolean, maxFileSize?: number}} AssetCapabilities
 */

/**
 * 缺少方法表示能力不可用；异步失败应抛错，写入返回值由宿主定义。
 * @typedef {Object} AssetHost
 * @property {(query: AssetListQuery) => AssetPage | Promise<AssetPage>} [list]
 * @property {(query: AssetCapabilityQuery) => AssetCapabilities | Promise<AssetCapabilities>} [capabilities]
 * @property {(request: AssetUploadRequest) => unknown | Promise<unknown>} [upload]
 * @property {(request: AssetRemoveRequest) => unknown | Promise<unknown>} [remove]
 * @property {(request: AssetRenameRequest) => unknown | Promise<unknown>} [rename]
 */

export {};
