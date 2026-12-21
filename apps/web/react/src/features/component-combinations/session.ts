import { createScreenSession, type CommandInfo, type ScreenDocument } from '@w3d/screen-core';
import { readToken } from '../../api/client';
import { assertActor } from '../organization/authority';
import { updateCombination, type ComponentCombination } from './api';
import { combinationDocument, definitionFromDocument, hashCombinationDefinition } from './model';
import { reconcileKLineSources } from '../../editors/screen/data/kline-source-coherence';

export function createCombinationSession(value: ComponentCombination, actor: string, allowed: () => boolean) {
    let saved = structuredClone(value);
    let artifactWrite: { signal: AbortSignal; onCommit: () => void } | undefined;
    const session = createScreenSession({ projectId: value.id, pageUid: 'combination', draftRevision: 1, content: combinationDocument(value.definition, value.name), reconcileChange: reconcileKLineSources, persist: async request => {
        const write = artifactWrite;
        assertActor(actor, allowed());
        const document = JSON.parse(request.contentJson) as ReturnType<typeof combinationDocument>;
        const name = String(document.editCanvasConfig.projectName || '').trim();
        if (!name) throw Error('请输入组合名称');
        const baseline = saved, expectedDefinitionHash = await hashCombinationDefinition(baseline.definition);
        assertActor(actor, allowed());
        write?.signal.throwIfAborted();
        write?.onCommit();
        const signal = write ? AbortSignal.any([request.signal, write.signal]) : request.signal;
        const result = await updateCombination(value.id, {
            name, description: baseline.description, definition: definitionFromDocument(baseline.definition, document),
            expectedDefinitionHash, expectedRevisionToken: baseline.revisionToken,
        }, signal);
        signal.throwIfAborted();
        if (readToken() !== actor) throw Error('登录身份已变化，请重新打开组合核对保存结果');
        saved = result;
        return { draftRevision: request.expectedRevision + 1 };
    } });
    return { session, getSaved: () => saved, acceptPublished: (value: ComponentCombination) => { saved = value; },
        commitArtifact: async (info: CommandInfo, revision: number, update: (document: ScreenDocument) => void, options: { signal: AbortSignal; onCommit: () => void }) => {
            artifactWrite = options;
            try { return await session.commit(info, revision, update); }
            finally { artifactWrite = undefined; }
        } };
}
export type CombinationSession = ReturnType<typeof createCombinationSession>;
