export const W3D_CONTRACT_VERSION = 'w3d-contracts/v1';
export const W3D_ACTION_PROTOCOL_VERSION = 'w3d-actions/v1';

/**
 * @typedef {Object} W3DActionEnvelope
 * @property {string} type
 * @property {Record<string, unknown>} params
 * @property {string} [protocolVersion]
 * @property {string} [requestId]
 * @property {string} [idempotencyKey]
 * @property {string} [projectId]
 * @property {string} [sceneId]
 * @property {string|number} [contextRevision]
 */

/**
 * @typedef {Object} W3DActionResultEnvelope
 * @property {boolean} success
 * @property {string} [message]
 * @property {unknown} [data]
 * @property {string} [protocolVersion]
 * @property {string} [requestId]
 * @property {string} [errorCode]
 * @property {boolean} [stale]
 */

const isPlainObject = (value) => (
    value !== null && typeof value === 'object' && !Array.isArray(value)
);

/**
 * 构造可跨进程传输的 Action。参数只保留普通对象，业务扩展字段由 metadata 显式传入。
 * @param {string} type
 * @param {Record<string, unknown>} [params]
 * @param {Partial<W3DActionEnvelope>} [metadata]
 * @returns {W3DActionEnvelope}
 */
export function createW3DAction(type, params = {}, metadata = {}) {
    const normalizedType = String(type || '').trim();
    if (!normalizedType) throw new Error('W3D action type 不能为空');
    return {
        ...metadata,
        protocolVersion: metadata.protocolVersion || W3D_ACTION_PROTOCOL_VERSION,
        type: normalizedType,
        params: isPlainObject(params) ? { ...params } : {}
    };
}

/**
 * 将外部输入收敛为协议 envelope；不判断动作是否已注册，注册校验由执行器负责。
 * @param {unknown} action
 * @returns {W3DActionEnvelope|null}
 */
export function normalizeW3DActionEnvelope(action) {
    if (!isPlainObject(action) || typeof action.type !== 'string' || !action.type.trim()) return null;
    return {
        ...action,
        ...createW3DAction(action.type, action.params, {
        protocolVersion: typeof action.protocolVersion === 'string' && action.protocolVersion.trim()
            ? action.protocolVersion
            : W3D_ACTION_PROTOCOL_VERSION,
        requestId: typeof action.requestId === 'string' ? action.requestId : undefined,
        idempotencyKey: typeof action.idempotencyKey === 'string' ? action.idempotencyKey : undefined,
        projectId: typeof action.projectId === 'string' ? action.projectId : undefined,
        sceneId: typeof action.sceneId === 'string' ? action.sceneId : undefined,
        contextRevision: typeof action.contextRevision === 'string' || typeof action.contextRevision === 'number'
            ? action.contextRevision
            : undefined
        })
    };
}

/**
 * 创建统一 Action 回执；result 中的业务字段保持原样，协议元数据由本函数覆盖。
 * @param {boolean} success
 * @param {Partial<W3DActionResultEnvelope> & Record<string, unknown>} [result]
 * @param {W3DActionEnvelope} [request]
 * @returns {W3DActionResultEnvelope & Record<string, unknown>}
 */
export function createW3DActionResult(success, result = {}, request) {
    return {
        ...result,
        success: Boolean(success),
        protocolVersion: request?.protocolVersion || W3D_ACTION_PROTOCOL_VERSION,
        ...(request?.requestId ? { requestId: request.requestId } : {})
    };
}
