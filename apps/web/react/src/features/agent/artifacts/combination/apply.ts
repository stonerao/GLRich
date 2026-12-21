import { findComponent, type DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { createRegisteredComponent, screenRenderer, type RegisteredScreenKey } from '../../../../editors/screen/registry';
import { definitionFromDocument, hashCombinationDefinition } from '../../../component-combinations/model';
import type { CombinationSession } from '../../../component-combinations/session';
import { ArtifactCommitError } from '@w3d/agent-react/core/artifact-write';
import { patchComponent } from '../../hosts/screen';
import { normalizeCombinationDraft, type CombinationDraftEnvelope } from '@w3d/agent-react/artifacts/combination/schema';

export interface CombinationEditorContext {
    id: string; actor: string; controller: CombinationSession; current: () => boolean; editable: () => boolean;
}
export async function applyCombinationDraft(editor: CombinationEditorContext, input: CombinationDraftEnvelope, options: { runId: string; signal: AbortSignal; onCommit: () => void }): Promise<DataRecord> {
    const envelope = normalizeCombinationDraft(input as unknown as DataRecord), { target, draft } = envelope, { session } = editor.controller;
    const assertCurrent = () => {
        options.signal.throwIfAborted();
        if (!editor.current() || editor.id !== target.combinationId) throw Error('请返回草稿对应的组件组合编辑器');
        if (editor.actor !== readToken() || !editor.editable()) throw Error('当前身份或组合编辑权限已变化');
    };
    assertCurrent();
    const before = session.getSnapshot(), saved = editor.controller.getSaved();
    if (before.agentExecuting || before.committing || before.saveState === 'saving') throw Error('组件组合正在保存或执行，请稍后应用');
    const release = session.lockForAgent();
    let started = false;
    try {
        const [currentHash, savedHash] = await Promise.all([hashCombinationDefinition(definitionFromDocument(saved.definition, before.document)), hashCombinationDefinition(saved.definition)]);
        assertCurrent();
        if (currentHash !== target.baseDefinitionHash || savedHash !== target.baseDefinitionHash || session.getSnapshot().document !== before.document || editor.controller.getSaved() !== saved) throw Error('组件组合已被修改或保存，请关闭草稿后重新生成');
        if (!String(before.document.editCanvasConfig.projectName || '').trim()) throw Error('请先填写组合名称');
        const components = draft.actions.map(action => {
            const type = action.params.componentType;
            if (type === 'W3DEditor' || findComponent(type)?.visibility !== 'public' || !screenRenderer(type)) throw Error('组合草稿包含不可用的二维组件 ' + type);
            const component = createRegisteredComponent(type as RegisteredScreenKey, crypto.randomUUID());
            patchComponent(component, { ...action.params });
            return component;
        });
        const result = await editor.controller.commitArtifact({ label: '应用 Agent 组件组合', origin: 'agent', turnId: options.runId }, before.draftRevision, document => {
            document.componentList = draft.replaceCurrent ? components : [...document.componentList, ...components];
        }, { signal: options.signal, onCommit: () => { assertCurrent(); started = true; options.onCommit(); } });
        assertCurrent();
        return { committed: true, combinationId: editor.id, draftRevision: result.draftRevision, definitionHash: await hashCombinationDefinition(editor.controller.getSaved().definition), appliedCount: components.length };
    } catch (error) {
        if (!started) throw error;
        const status = error && typeof error === 'object' && 'status' in error ? Number(error.status) : 0;
        const rejected = status >= 400 && status < 500 && status !== 408;
        throw new ArtifactCommitError(rejected ? error instanceof Error ? error.message : String(error) : '组合保存回执未确认，请重新读取组合核对；当前草稿不会重复保存。', !rejected);
    } finally { release(); }
}
