import type { DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { createReactMigration, updateCustomComponent } from '../../../custom-components/api';
import { hashCustomSource, type CustomComponent, type CustomSource } from '../../../custom-components/source';
import { ArtifactCommitError } from '@w3d/agent-react/core/artifact-write';
import { normalizeCustomDraft, type CustomDraftEnvelope } from '@w3d/agent-react/artifacts/custom/schema';

export interface CustomEditorSession {
    id: string; actor: string; current: () => boolean; editable: () => boolean;
    source: () => CustomSource; savedSource: () => CustomSource; saved: (component: CustomComponent) => void; migrated: (component: CustomComponent) => void;
}
export async function applyCustomDraft(editor: CustomEditorSession, input: CustomDraftEnvelope, options: { runId: string; signal: AbortSignal; onCommit: () => void }): Promise<DataRecord> {
    const envelope = normalizeCustomDraft(input as unknown as DataRecord), { target, draft } = envelope;
    const migrating = draft.mode === 'migrate-react';
    const assertCurrent = () => { options.signal.throwIfAborted(); if (!editor.current() || editor.id !== target.componentId) throw Error('请打开草稿对应的组件编辑器'); if (editor.actor !== readToken() || !editor.editable()) throw Error('当前身份或组件编辑权限已变化'); };
    assertCurrent(); const source = editor.source(), savedSource = editor.savedSource(), baseline = JSON.stringify(source);
    if (source.manifest.framework === 'react' && draft.manifest.framework !== 'react') throw Error('React 组件不能应用其它框架的代码草稿，请重新生成');
    if (await hashCustomSource(source) !== target.baseEditorSourceHash) throw Error('编辑器源码已变化，请重新生成草稿');
    if (await hashCustomSource(savedSource) !== target.expectedServerSourceHash) throw Error('组件已保存过新版本，请重新生成草稿');
    assertCurrent(); if (JSON.stringify(editor.source()) !== baseline || editor.savedSource() !== savedSource) throw Error('源码正在变化，请重新生成草稿');
    options.onCommit();
    try {
        const patch = { template: draft.template, script: draft.script, style: draft.style, manifest: draft.manifest, expectedSourceHash: target.expectedServerSourceHash };
        const result = migrating ? await createReactMigration(target.componentId, { ...patch, requestId: options.runId }, options.signal) :
            await updateCustomComponent(target.componentId, { ...patch, agentGenerated: true }, options.signal);
        assertCurrent();
        if (!result?.id || (migrating ? result.id === target.componentId || result.manifest?.framework !== 'react' : result.id !== target.componentId)) throw Error('组件回执无效');
        if (migrating) editor.migrated(result); else editor.saved(result);
        return { committed: true, componentId: result.id, sourceHash: await hashCustomSource(result) };
    } catch (error) {
        const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0, knownRejection = status >= 400 && status < 500 && status !== 408;
        const uncertainMessage = migrating ? '迁移草稿创建结果未确认，请到组件库核对。' : '组件保存回执未确认，请重新读取组件核对。';
        throw new ArtifactCommitError(knownRejection ? error instanceof Error ? error.message : String(error) : uncertainMessage, !knownRejection);
    }
}
