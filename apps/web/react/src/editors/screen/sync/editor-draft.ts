import { ScreenDraftConflict, type ScreenSession } from '@w3d/screen-core';
import { readToken, requestData } from '../../../api/client';

interface Job { planId: string; baseRevision: number; content: string; revision?: number; head?: number }
interface EditorDraft {
    projectId: string; pageUid: string; sessionId: string; actor: string; session: ScreenSession;
    busy(): boolean;
    saved(revision: number): void;
}

export async function receiveEditorDraft(editor: EditorDraft, signal: AbortSignal) {
    const { projectId, pageUid, sessionId, actor, session } = editor;
    const active = () => !signal.aborted && readToken() === actor;
    if (!active()) return;
    const path = '/project/' + encodeURIComponent(projectId) + '/cli-editor/';
    const identity = { pageUid, sessionId };
    const { job } = await requestData<{ job: Job | null }>(path + 'poll', { method: 'POST', data: identity, signal });
    if (!job || !active()) return;
    const respond = (decision: 'accept' | 'conflict' | 'synced', detail?: string) =>
        requestData<{ status: string; draftRevision?: number }>(path + 'respond', {
            method: 'POST', data: { ...identity, planId: job.planId, decision, detail: detail?.slice(0, 512) }, signal
        });
    const snapshot = session.getSnapshot();
    if (job.revision !== undefined && job.head === snapshot.draftRevision && session.matchesSaved(job.content)) {
        await respond('synced'); return;
    }
    if (snapshot.committing || snapshot.agentExecuting || snapshot.saveState === 'saving' || editor.busy()) return;
    if (job.baseRevision !== snapshot.draftRevision) {
        if (job.revision === undefined && snapshot.dirty) await respond('conflict', '画布有基于另一修订的未保存修改');
        return;
    }
    let change;
    try {
        change = session.prepareCliDraft(job.content, job.baseRevision);
    } catch (reason) {
        if (reason instanceof ScreenDraftConflict && job.revision === undefined) await respond('conflict', reason.message);
        return;
    }
    try {
        const receipt = job.revision === undefined ? await respond('accept') : undefined;
        const revision = job.head ?? receipt?.draftRevision;
        if (!active() || revision === undefined || receipt && receipt.status !== 'succeeded') return;
        change.applied(revision);
        editor.saved(revision);
        await respond('synced');
    } finally {
        change.release();
    }
}
