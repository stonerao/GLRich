import { W3D_ACTION_PROTOCOL_VERSION } from './actionProtocol.js';

export const W3D_AI_PROTOCOL_VERSION = 'w3d-ai/v1';

/**
 * @typedef {Object} W3DAICatalogQuery
 * @property {string} [type]
 * @property {string} [query]
 * @property {string} [category]
 * @property {number} [limit]
 * @property {unknown} [signal]
 */

/**
 * @typedef {Object} W3DAgentResponse
 * @property {string} message
 * @property {import('./actionProtocol.js').W3DActionEnvelope[]} actions
 * @property {boolean} requireConfirmation
 * @property {string} [actionSummary]
 * @property {string} [protocolVersion]
 * @property {string} [actionProtocolVersion]
 */

/**
 * 编辑器只依赖这些能力；宿主可以实现更多平台 AI 方法，但不能要求 SDK 访问平台 Store。
 * @typedef {Object} W3DAIClient
 * @property {(query?: W3DAICatalogQuery) => Promise<unknown>} [getW3DCatalog]
 * @property {(query?: {query?: string, signal?: unknown}) => Promise<unknown>} [getW3DSkills]
 * @property {() => Promise<unknown>} [checkStatus]
 * @property {(input: string, context?: Record<string, unknown>) => Promise<W3DAgentResponse>} [agentExecute]
 * @property {(input: string, context?: Record<string, unknown>, onMessage?: (content: string, fullMessage: string) => void, onAction?: (actions: import('./actionProtocol.js').W3DActionEnvelope[], summary: string, requireConfirmation: boolean) => void, options?: {signal?: unknown}) => Promise<W3DAgentResponse>} [agentStream]
 * @property {(payload: Record<string, unknown>) => Promise<any>} [sceneDesign]
 * @property {(key: string, sourceHash: string) => Promise<any>} [sceneBlueprint]
 */

/** @type {W3DAIClient} */
export const w3dAIProtocolDefaults = Object.freeze({
    protocolVersion: W3D_AI_PROTOCOL_VERSION,
    actionProtocolVersion: W3D_ACTION_PROTOCOL_VERSION
});
