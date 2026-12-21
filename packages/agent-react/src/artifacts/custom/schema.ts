import { record, type DataRecord } from '@w3d/screen-core';
import { normalizeManifest, stableJson, type CustomSource } from './source';
import { sha256Text } from '../../core/hash';

export const CUSTOM_DRAFT_TOOL = 'component.fill_custom_component_draft';
export const CUSTOM_DRAFT_SCHEMA = 'glrich.custom-component-draft/v1';
export interface CustomDraftEnvelope {
    schemaVersion: typeof CUSTOM_DRAFT_SCHEMA; applyMode: 'review_only';
    target: { componentId: string; componentName: string; baseEditorSourceHash: string; expectedServerSourceHash: string };
    draft: CustomSource & { source: 'ai' | 'fallback'; mode: 'generate' | 'repair' | 'migrate-react'; summary: string; warnings: string[];
        analysis: { safe: true; errors: string[]; warnings: string[]; metrics: { templateBytes: number; scriptBytes: number; styleBytes: number; manifestBytes: number; totalBytes: number } } };
}
const bytes = (text: string) => new TextEncoder().encode(text).length;
const messages = (value: unknown) => Array.isArray(value) ? value.map(item => String(item).slice(0, 500)).slice(0, 12) : [];
export function normalizeCustomDraft(input: DataRecord): CustomDraftEnvelope {
    if (input.schemaVersion !== CUSTOM_DRAFT_SCHEMA || input.applyMode !== 'review_only') throw Error('自定义组件草稿协议无效');
    const target = record(input.target), draft = record(input.draft), analysis = record(draft.analysis);
    if (typeof target.componentId !== 'string' || !target.componentId || typeof target.componentName !== 'string' || !target.componentName || !/^[a-f0-9]{64}$/.test(String(target.baseEditorSourceHash)) || !/^[a-f0-9]{64}$/.test(String(target.expectedServerSourceHash))) throw Error('自定义组件草稿目标或源码版本无效');
    for (const [key, limit] of [['template', 8192], ['script', 12288], ['style', 6144]] as const) if (typeof draft[key] !== 'string' || draft[key].length > limit) throw Error('自定义组件草稿代码无效或过长');
    const source: CustomSource = { template: draft.template as string, script: draft.script as string, style: draft.style as string, manifest: normalizeManifest(draft.manifest) }, manifestBytes = bytes(JSON.stringify(source.manifest));
    const metrics = { templateBytes: bytes(source.template), scriptBytes: bytes(source.script), styleBytes: bytes(source.style), manifestBytes, totalBytes: bytes([source.template, source.script, source.style, JSON.stringify(source.manifest)].join('\n')) };
    if (manifestBytes > 5 * 1024 || metrics.totalBytes > 24 * 1024 || analysis.safe !== true || Array.isArray(analysis.errors) && analysis.errors.length) throw Error('自定义组件草稿未通过安全扫描或大小限制');
    const { mode, source: origin } = draft;
    if ((origin !== 'ai' && origin !== 'fallback') || (mode !== 'generate' && mode !== 'repair' && mode !== 'migrate-react')) throw Error('自定义组件草稿来源或模式无效');
    if (mode === 'migrate-react' && (origin !== 'ai' || source.manifest.framework !== 'react' || !source.script.trim())) throw Error('React 迁移草稿无效，请重新生成');
    return { schemaVersion: CUSTOM_DRAFT_SCHEMA, applyMode: 'review_only', target: { componentId: target.componentId, componentName: target.componentName.slice(0, 120), baseEditorSourceHash: String(target.baseEditorSourceHash), expectedServerSourceHash: String(target.expectedServerSourceHash) }, draft: { ...source, source: origin, mode, summary: String(draft.summary || '').slice(0, 500), warnings: messages(draft.warnings), analysis: { safe: true, errors: [], warnings: messages(analysis.warnings), metrics } } };
}
export const hashCustomDraft = (envelope: CustomDraftEnvelope) => sha256Text(stableJson(envelope));
