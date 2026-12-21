import {
    EDITOR_ACTION_MAPPING,
    W3D_ACTION_PROTOCOL_VERSION,
    createW3DActionResult,
    normalizeAIAction,
    normalizeW3DActionEnvelope
} from '@w3d/contracts';
export { executeW3DActionBatch } from './batch.js';

export type W3DActionType = keyof typeof EDITOR_ACTION_MAPPING;

export interface W3DActionResult {
    success: boolean;
    message?: string;
    data?: unknown;
    protocolVersion?: string;
    requestId?: string;
    errorCode?: string;
    stale?: boolean;
    [key: string]: unknown;
}

export type W3DActionHandler = (
    params: Record<string, unknown>
) => W3DActionResult | Promise<W3DActionResult>;

export type W3DActionHandlers = Readonly<Partial<Record<W3DActionType, W3DActionHandler>>>;

type CachedActionResult = {
    signature: string;
    result: W3DActionResult;
};

const ACTION_IDEMPOTENCY_CACHE_LIMIT = 256;
type ActionIdempotencyCache = {
    completed: Map<string, CachedActionResult>;
    pending: Map<string, { signature: string; result: Promise<W3DActionResult> }>;
};
const actionIdempotencyCaches = new WeakMap<object, ActionIdempotencyCache>();

function getActionIdempotencyCache(handlers: W3DActionHandlers) {
    const owner = handlers as object;
    let cache = actionIdempotencyCaches.get(owner);
    if (!cache) {
        cache = { completed: new Map(), pending: new Map() };
        actionIdempotencyCaches.set(owner, cache);
    }
    return cache;
}

function getActionSignature(envelope: {
    protocolVersion?: string;
    type: string;
    params: Record<string, unknown>;
    projectId?: string;
    sceneId?: string;
}) {
    try {
        return JSON.stringify({
            protocolVersion: envelope.protocolVersion,
            type: envelope.type,
            params: envelope.params,
            projectId: envelope.projectId,
            sceneId: envelope.sceneId
        });
    } catch {
        return undefined;
    }
}

/** 执行能力由宿主显式注入；模块自身不访问编辑器 Store 或浏览器。 */
export async function executeW3DAction(
    action: unknown,
    handlers: W3DActionHandlers
): Promise<W3DActionResult> {
    const envelope = normalizeW3DActionEnvelope(action);
    if (envelope && envelope.protocolVersion !== W3D_ACTION_PROTOCOL_VERSION) {
        return createW3DActionResult(false, {
            message: `Unsupported W3D Action protocol version: ${envelope.protocolVersion}`,
            errorCode: 'UNSUPPORTED_PROTOCOL_VERSION',
            receivedProtocolVersion: envelope.protocolVersion,
            supportedProtocolVersions: [W3D_ACTION_PROTOCOL_VERSION]
        }, { ...envelope, protocolVersion: W3D_ACTION_PROTOCOL_VERSION });
    }
    if (!envelope) {
        return createW3DActionResult(false, { message: '无效的操作指令', errorCode: 'INVALID_ACTION' });
    }
    const idempotencyKey = envelope.idempotencyKey?.trim();
    const idempotencySignature = idempotencyKey ? getActionSignature(envelope) : undefined;
    const idempotencyCache = idempotencyKey && idempotencySignature
        ? getActionIdempotencyCache(handlers)
        : undefined;
    if (idempotencyCache && idempotencyKey && idempotencySignature) {
        const cached = idempotencyCache.completed.get(idempotencyKey) || idempotencyCache.pending.get(idempotencyKey);
        if (cached) {
            if (cached.signature !== idempotencySignature) {
                return createW3DActionResult(false, {
                    message: `Idempotency key 已用于其他 W3D Action: ${idempotencyKey}`,
                    errorCode: 'IDEMPOTENCY_CONFLICT'
                }, envelope);
            }
            const result = await cached.result;
            return {
                ...result,
                ...(envelope.requestId ? { requestId: envelope.requestId } : {}),
                replayed: true
            };
        }
    }
    const rememberResult = (result: W3DActionResult) => {
        if (idempotencyCache && idempotencyKey && idempotencySignature) {
            if (idempotencyCache.completed.size >= ACTION_IDEMPOTENCY_CACHE_LIMIT) {
                const oldestKey = idempotencyCache.completed.keys().next().value;
                if (oldestKey) idempotencyCache.completed.delete(oldestKey);
            }
            idempotencyCache.completed.set(idempotencyKey, { signature: idempotencySignature, result });
        }
        return result;
    };
    const normalized = normalizeAIAction(envelope) as { type: string; params: Record<string, unknown> };
    const type = normalized.type as W3DActionType;
    const handler = Object.hasOwn(EDITOR_ACTION_MAPPING, type) && Object.hasOwn(handlers, type)
        ? handlers[type]
        : undefined;
    if (typeof handler !== 'function') {
        return rememberResult(createW3DActionResult(false, {
            message: `未知的操作类型: ${type}`,
            errorCode: 'UNKNOWN_ACTION',
            availableActions: Object.keys(handlers).filter((key) => Object.hasOwn(EDITOR_ACTION_MAPPING, key))
        }, envelope));
    }
    const pending = Promise.resolve().then(async () => {
        try {
            const result = await handler(normalized.params);
            return rememberResult(createW3DActionResult(result.success, result, envelope));
        } catch (error) {
            return rememberResult(createW3DActionResult(false, {
                message: `执行操作失败: ${error instanceof Error ? error.message : String(error)}`,
                errorCode: 'ACTION_EXECUTION_FAILED'
            }, envelope));
        }
    });
    if (idempotencyCache && idempotencyKey && idempotencySignature) idempotencyCache.pending.set(idempotencyKey, { signature: idempotencySignature, result: pending });
    return pending.finally(() => { if (idempotencyCache && idempotencyKey) idempotencyCache.pending.delete(idempotencyKey); });
}
