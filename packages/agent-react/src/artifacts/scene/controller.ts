import { compileSceneRecipe, mergeSceneRecipe } from '@w3d/contracts';
import { sceneContentHash } from '@w3d/contracts/scene-content-hash';
import { sceneRecipeDomainSchema } from '@w3d/contracts/schemas';
import { importedProject, type W3DProject, type W3DSession } from '@w3d/editor-w3d-react/core';
import type { DataRecord } from '@w3d/screen-core';
import type { AgentDashboardDesignArtifact, DashboardCandidateKey } from '../dashboard/design';
export interface SceneDesignTransport {
    request: (payload: DataRecord, signal: AbortSignal) => Promise<AgentDashboardDesignArtifact>;
    blueprint: (reference: { blueprintRef: string; sourceHash: string }, signal: AbortSignal) => Promise<DataRecord>;
}

export interface SceneDesignSnapshot {
    design: AgentDashboardDesignArtifact | null; selectedKey: DashboardCandidateKey; preview: W3DProject | null;
    busy: boolean; applying: boolean; previewReady: boolean; applied: boolean; canUndo: boolean; status: string; error: string;
}
export const emptySceneDesign: SceneDesignSnapshot = { design: null, selectedKey: 'A', preview: null, busy: false, applying: false, previewReady: false, applied: false, canUndo: false, status: '', error: '' };
export function createSceneDesignController(options: { session: W3DSession; projectId: string; isCurrent: () => boolean; identity: () => string; settle: (document: W3DProject, signal: AbortSignal) => Promise<void>; api: SceneDesignTransport }) {
    const api = options.api, session = options.session, identity = options.identity(), listeners = new Set<() => void>();
    let state: SceneDesignSnapshot = { ...emptySceneDesign }, active: AbortController | null = null, generation = 0, disposed = false;
    let prepared: { before: W3DProject; document: W3DProject; hash: string } | null = null, applied: W3DProject | null = null;
    const current = () => !disposed && options.isCurrent() && options.identity() === identity;
    const check = (signal: AbortSignal) => { signal.throwIfAborted(); if (!current()) throw new Error('场景所属编辑器或登录身份已变化'); };
    const finishOwnedState = (patch: Partial<SceneDesignSnapshot>) => { if (!disposed) { state = { ...state, ...patch }; if (current()) listeners.forEach(listener => listener()); } };
    const publish = (patch: Partial<SceneDesignSnapshot>) => { if (current()) finishOwnedState(patch); };
    const unchanged = (before: W3DProject) => { if (session.getSnapshot().document !== before) throw new Error('当前场景已变化，请重新生成方案'); };
    async function operation(work: (signal: AbortSignal) => Promise<void>, applying = false) {
        if (state.applying || !current()) return false;
        active?.abort(); const controller = new AbortController(), ticket = ++generation; active = controller;
        publish({ busy: true, applying, error: '', status: '' });
        try { await work(controller.signal); check(controller.signal); return true; }
        catch (error) { if (ticket === generation) finishOwnedState({ error: controller.signal.aborted ? '已停止本次场景设计' : error instanceof Error ? error.message : '场景设计失败' }); return false; }
        finally { if (ticket === generation) { active = null; finishOwnedState({ busy: false, applying: false }); } }
    }
    async function request(input: string, previous: AgentDashboardDesignArtifact | undefined, continuation: DataRecord | undefined, signal: AbortSignal) {
        const before = session.getSnapshot().document, hash = await sceneContentHash(before); check(signal); unchanged(before);
        const recipe = before.sceneRecipe as { namespace?: string; blueprint?: string; features?: string[] } | undefined;
        const design = await api.request({ input, projectId: options.projectId || undefined, previous, continuation,
            context: { source: 'W3D_SHORTCUT', editorKind: 'w3d', contentFingerprint: hash, canvas: { width: 2560, height: 1440 },
                components: before.components.map(({ id, name, type }) => ({ id, name, type })),
                embeddedScenes: [{ componentId: 'native-scene', name: before.name || '当前三维场景', namespace: recipe?.namespace || `native:${options.projectId || 'scene'}`, blueprintRef: recipe?.blueprint, features: recipe?.features || [], contentHash: hash }] } }, signal);
        check(signal); unchanged(before);
        if (design.target.projectId !== (options.projectId || 'native-scene') || design.target.baseContentHash !== hash) throw new Error('场景方案目标或内容版本不一致');
        prepared = null; applied = null;
        publish({ design, selectedKey: design.candidates[0]?.key || 'A', preview: null, previewReady: false, applied: false, canUndo: false });
        if (design.phase === 'proposals') await prepare(design, design.candidates[0].key, signal);
    }
    async function prepare(design: AgentDashboardDesignArtifact, key: DashboardCandidateKey, signal: AbortSignal) {
        const candidate = design.candidates.find(item => item.key === key);
        if (!candidate) throw new Error('场景方案不存在');
        prepared = null; publish({ selectedKey: key, preview: null, previewReady: false });
        const before = session.getSnapshot().document, hash = await sceneContentHash(before); check(signal); unchanged(before);
        if (hash !== design.target.baseContentHash) throw new Error('当前场景已变化，请重新生成方案');
        const spec = sceneRecipeDomainSchema.parse(candidate.envelope.draft.scene.recipe), blueprint = await api.blueprint(spec, signal); check(signal); unchanged(before);
        const generated = compileSceneRecipe(blueprint, { ...spec, dataMode: design.brief.dataMode });
        const document = importedProject(mergeSceneRecipe(before, generated, { mode: candidate.envelope.draft.scene.mergeMode }));
        const preparedHash = await sceneContentHash(document); check(signal); unchanged(before);
        prepared = { before, document, hash: preparedHash };
        publish({ preview: document, previewReady: false });
    }
    return {
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, getSnapshot: () => state,
        async start(input: string) {
            if (state.busy) throw new Error('请先完成或停止当前场景设计');
            const success = await operation(signal => request(input, undefined, undefined, signal));
            if (!success) throw new Error(state.error || '场景设计已停止');
            return state.design?.phase === 'questions' ? '请核对场景需求，再生成可比较的方案。' : '场景功能方案已生成，请预览后应用。';
        },
        generate: (answers: Record<string, string>, candidateCount: 2 | 3) => operation(async signal => { const design = state.design; if (!design) throw new Error('场景设计已释放'); await request(design.brief.originalInput, design, { answers, candidateCount, dataMode: design.brief.dataMode }, signal); }),
        select: (key: DashboardCandidateKey) => operation(async signal => { if (!state.design || state.applied) return; await prepare(state.design, key, signal); }),
        previewStatus(document: W3DProject, status: { loading: boolean; error: string }) {
            if (disposed || prepared?.document !== document) return;
            if (!current()) { if (status.loading) state = { ...state, previewReady: false }; return; }
            publish({ previewReady: !status.loading && !status.error, error: status.error });
        },
        apply: () => operation(async signal => {
            const proof = prepared; if (!proof || !state.previewReady || state.applied) throw new Error('请等待当前方案的真实预览加载成功');
            const before = session.getSnapshot().document, hash = await sceneContentHash(before); check(signal); unchanged(before);
            if (hash !== state.design?.target.baseContentHash || before !== proof.before) throw new Error('当前场景已变化，请重新生成方案');
            try {
                const changed = await session.applyProject({ type: 'replace_project', projectData: proof.document, expected: before }, async document => { await options.settle(document, signal); check(signal); });
                check(signal); applied = changed ? session.getSnapshot().document : null;
                publish({ applied: true, canUndo: changed, status: changed ? '场景功能已应用；保存三维工程后同步到页面。' : '当前场景已与该方案一致。' });
            } catch (error) {
                if (current() && session.getSnapshot().document === before) await options.settle(before, new AbortController().signal);
                throw error;
            }
        }, true),
        undo: () => operation(async signal => {
            const proof = prepared, expected = applied; if (!proof || !expected) throw new Error('没有可撤销的场景生成');
            if (session.getSnapshot().document !== expected || await sceneContentHash(expected) !== proof.hash) throw new Error('场景已有后续编辑，不能覆盖撤销'); check(signal);
            try { await session.undoProject(expected, document => options.settle(document, signal)); }
            catch (error) { if (current() && session.getSnapshot().document === expected) await options.settle(expected, new AbortController().signal); throw error; }
            check(signal); applied = null;
            publish({ applied: false, canUndo: false, status: '已撤销本次生成' });
        }, true),
        stop: () => { if (!state.applying) active?.abort(); },
        clear() { if (state.applying) return; generation++; active?.abort(); active = null; prepared = null; applied = null; publish({ ...emptySceneDesign }); },
        dispose() { disposed = true; generation++; active?.abort(); active = null; prepared = null; applied = null; listeners.clear(); }
    };
}
export type SceneDesignController = ReturnType<typeof createSceneDesignController>;
