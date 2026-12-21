import type { DataRecord } from '@w3d/screen-core';
import { stableCombinationJson } from './json';
import { sha256Text } from '../../core/hash';
export const COMBINATION_DRAFT_SCHEMA = 'glrich.component-combination-draft/v1';
export const COMBINATION_DRAFT_TOOL = 'component.fill_component_combination_draft';
export interface CombinationAction {
    type: 'add_component';
    params: {
        componentType: string;
        name: string;
        attr: {
            x: number;
            y: number;
            w: number;
            h: number;
            zIndex: number;
        };
        config: DataRecord;
    };
}
export interface CombinationDraft {
    source: 'ai' | 'fallback';
    replaceCurrent: boolean;
    summary: string;
    warnings: string[];
    canvas: {
        width: number;
        height: number;
    };
    actions: CombinationAction[];
}
export interface CombinationDraftEnvelope {
    schemaVersion: typeof COMBINATION_DRAFT_SCHEMA;
    applyMode: 'review_only';
    target: {
        combinationId: string;
        combinationName: string;
        baseDefinitionHash: string;
    };
    draft: CombinationDraft;
}
function record(value: unknown, field: string): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
        throw new Error(`Agent 组件组合草稿字段 ${field} 无效`);
    }
    return value as Record<string, unknown>;
}
function text(value: unknown, maxLength: number) {
    return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}
function integer(value: unknown, min: number, max: number, fallback: number) {
    const number = Number(value);
    return Math.min(max, Math.max(min, Number.isFinite(number) ? Math.round(number) : fallback));
}
function safeConfig(value: unknown, depth = 0): Record<string, unknown> {
    if (depth > 4)
        return {};
    const source = record(value || {}, 'config');
    const result: Record<string, unknown> = {};
    const forbidden = /^(?:__proto__|prototype|constructor|on[A-Z_]|events?|script|code|function|javascript|formatter|render|callback|handler|request|dataBinding|remote|api|endpoint|url|uri|src|href|link)$/i;
    Object.entries(source)
        .slice(0, 50)
        .forEach(([key, child]) => {
            if (forbidden.test(key)) return;
            if (typeof child === 'string') result[key] = child.slice(0, 1000);
            else if (typeof child === 'number' && Number.isFinite(child)) result[key] = child;
            else if (typeof child === 'boolean' || child === null) result[key] = child;
            else if (Array.isArray(child)) {
                result[key] = child.slice(0, 50).map(item => {
                    if (typeof item === 'string') return item.slice(0, 500);
                    if (item && typeof item === 'object') return safeConfig(item, depth + 1);
                    return item;
                });
            } else if (child && typeof child === 'object') result[key] = safeConfig(child, depth + 1);
        });
    return result;
}
export function normalizeCombinationDraft(input: Record<string, unknown>): CombinationDraftEnvelope {
    if (input.schemaVersion !== COMBINATION_DRAFT_SCHEMA ||
        input.applyMode !== 'review_only') {
        throw new Error('Agent 组件组合草稿协议版本或应用模式无效');
    }
    const target = record(input.target, 'target');
    const draft = record(input.draft, 'draft');
    const canvas = record(draft.canvas, 'draft.canvas');
    const width = integer(canvas.width, 1, 10000, 800);
    const height = integer(canvas.height, 1, 10000, 480);
    const actions = (Array.isArray(draft.actions) ? draft.actions : [])
        .slice(0, 30)
        .map((value, index): CombinationAction | null => {
            const action = record(value, `draft.actions[${index}]`);
            if (action.type !== 'add_component') return null;
            const params = record(action.params, `draft.actions[${index}].params`);
            const attr = record(params.attr, `draft.actions[${index}].params.attr`);
            const componentType = text(params.componentType || params.type, 128);
            if (!componentType) return null;
            const w = integer(attr.w, 20, width, Math.max(80, Math.floor(width / 3)));
            const h = integer(attr.h, 20, height, Math.max(60, Math.floor(height / 3)));
            return {
                type: 'add_component',
                params: {
                    componentType,
                    name: text(params.name, 160) || componentType,
                    attr: {
                        x: integer(attr.x, 0, Math.max(0, width - w), 0),
                        y: integer(attr.y, 0, Math.max(0, height - h), 0),
                        w,
                        h,
                        zIndex: integer(attr.zIndex, 0, 10000, index + 1)
                    },
                    config: safeConfig(params.config)
                }
            };
        })
        .filter((action): action is CombinationAction => Boolean(action));
    const baseDefinitionHash = text(target.baseDefinitionHash, 64);
    if (!/^[a-f0-9]{64}$/.test(baseDefinitionHash)) {
        throw new Error('Agent 组件组合基准指纹无效');
    }
    if (!actions.length)
        throw new Error('Agent 组件组合草稿不包含可用组件');
    return {
        schemaVersion: COMBINATION_DRAFT_SCHEMA,
        applyMode: 'review_only',
        target: {
            combinationId: text(target.combinationId, 64),
            combinationName: text(target.combinationName, 120),
            baseDefinitionHash
        },
        draft: {
            source: draft.source === 'ai' ? 'ai' : 'fallback',
            replaceCurrent: draft.replaceCurrent !== false,
            summary: text(draft.summary, 500),
            warnings: Array.isArray(draft.warnings)
                ? draft.warnings.slice(0, 12).map(item => text(item, 500)).filter(Boolean)
                : [],
            canvas: { width, height },
            actions
        }
    };
}
export const hashCombinationDraft = (envelope: CombinationDraftEnvelope) => sha256Text(stableCombinationJson(envelope));
