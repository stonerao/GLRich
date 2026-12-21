/** 场景完整数据契约收敛前保留扩展字段，不限定业务项目模型。
 * @typedef {Record<string, unknown>} ProjectSnapshot
 */

/**
 * 编辑器保存独立快照时传入的选项，宿主不得用回执覆盖正在编辑的数据。
 * @typedef {Object} ProjectSaveOptions
 * @property {true} silent
 * @property {false} syncEditorData
 * @property {'editor-save'} reason
 */

/**
 * 缺少方法表示能力不可用。save 失败应抛错；兼容既有 false/null 失败回执，
 * undefined 回执仍按既有逻辑视为成功。reload 由宿主重新加载并同步项目数据。
 * supportsReleases 仅声明 UI 能力，不代替服务端权限检查。
 * @typedef {Object} ProjectHost
 * @property {(snapshot: ProjectSnapshot, options: ProjectSaveOptions) => unknown | Promise<unknown>} [save]
 * @property {() => unknown | Promise<unknown>} [reload]
 * @property {(request?: {projectId?: string, snapshot?: ProjectSnapshot}) => unknown | Promise<unknown>} [preview]
 * @property {(request?: {projectId?: string}) => unknown | Promise<unknown>} [close]
 * @property {(request?: Record<string, unknown>) => unknown | Promise<unknown>} [openReleaseCenter]
 * @property {(request?: Record<string, unknown>) => unknown | Promise<unknown>} [openProjectSettings]
 * @property {(request?: Record<string, unknown>) => unknown | Promise<unknown>} [openSdkDocs]
 * @property {boolean} [allowInternalUIFallback] 是否允许宿主明确选择编辑器内部 UI Store 兼容动作
 * @property {boolean} [supportsReleases]
 */

export {};
