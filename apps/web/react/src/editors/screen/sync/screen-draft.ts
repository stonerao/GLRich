import { useLayoutEffect, useRef, useState } from 'react';
import type { ScreenSession } from '@w3d/screen-core';
import { readToken, ApiError } from '../../../api/client';
import { fetchEditorProject, type Project, type ProjectPage } from '../../../api/projects';
import { useProjectChanges } from './project-changes';
import { receiveEditorDraft } from './editor-draft';

interface ScreenSync {
    project?: Project;
    pageUid?: string;
    session?: ScreenSession;
    actor: string;
    accountId: string;
    canRefresh: () => boolean;
    refreshed: (project: Project, page: ProjectPage) => void;
    editor?: { sessionId?: string; busy(): boolean; saved(revision: number): void; refreshProjectAfterSave?(): boolean };
}

interface SyncNotice {
    session: ScreenSession;
    releaseId: string | null;
    releaseChanged?: boolean;
    pendingRevision?: number;
}

export function useScreenDraftSync(input: ScreenSync) {
    const current = useRef(input);
    const notice = useRef<SyncNotice | null>(null);
    const [visible, setVisible] = useState<SyncNotice | null>(null);
    useLayoutEffect(() => { current.current = input; });
    useProjectChanges(input.session && input.project ? input.project.id : '', input.actor, input.accountId, async (head, signal) => {
        const { session, project, pageUid, actor, canRefresh, editor } = current.current;
        if (!session || !project || !pageUid) return;
        if (editor?.sessionId) {
            // 交接端点暂不可用时，仍继续原有的草稿修订同步。
            await receiveEditorDraft({ ...editor, sessionId: editor.sessionId, session, actor, pageUid, projectId: project.id }, signal)
                .catch(() => undefined);
            if (signal.aborted || current.current.session !== session) return;
        }
        const previous = notice.current?.session === session ? notice.current : { session, releaseId: project.currentPublishedReleaseId ?? null };
        const publish = (pendingRevision?: number) => {
            const releaseChanged = previous.releaseChanged || previous.releaseId !== head.currentPublishedReleaseId;
            if (notice.current?.session === session && pendingRevision === previous.pendingRevision && releaseChanged === previous.releaseChanged && previous.releaseId === head.currentPublishedReleaseId) return;
            notice.current = { session, pendingRevision, releaseChanged, releaseId: head.currentPublishedReleaseId };
            setVisible(notice.current);
        };
        const before = session.getSnapshot();
        if (head.draftRevision <= before.draftRevision) {
            publish();
            // 本地保存已确认正文版本，子路由解除关联后仍需读取同一版本的页面目录。
            if (!editor || head.draftRevision !== before.draftRevision || head.draftRevision <= (project.draftRevision ?? 0) ||
                editor.busy() || before.saveState === 'saving' || !editor.refreshProjectAfterSave?.()) return;
            const nextProject = await fetchEditorProject(project.id, signal);
            const nextPage = nextProject.pages?.find(item => item.pageUid === pageUid);
            if (!signal.aborted && readToken() === actor && current.current.session === session && !current.current.editor?.busy() &&
                nextPage && nextProject.draftRevision === session.getSnapshot().draftRevision &&
                nextProject.draftRevision > (current.current.project?.draftRevision ?? 0)) current.current.refreshed(nextProject, nextPage);
            return;
        }
        publish(head.draftRevision);
        if (!canRefresh() || before.dirty || before.committing || before.agentExecuting || before.saveState === 'saving') return;

        const nextProject = await fetchEditorProject(project.id, signal).catch((reason: unknown) => {
            if (reason instanceof ApiError && reason.status === 404) return;
            throw reason;
        });
        if (signal.aborted || readToken() !== actor || current.current.session !== session || !current.current.canRefresh()) return;
        if (!nextProject || session.getSnapshot().version !== before.version) return;
        const revision = nextProject.draftRevision;
        const matches = nextProject.pages?.filter(page => page.pageUid === pageUid);
        if (revision === undefined || revision < head.draftRevision || matches?.length !== 1) return;
        const nextPage = { ...matches[0], draftRevision: revision };
        const accepted = session.refreshSaved(nextPage.contentJson || '{}', revision, {
            width: nextPage.width ?? nextProject.defaultWidth, height: nextPage.height ?? nextProject.defaultHeight,
            name: nextProject.projectName,
        });
        if (!accepted) return;
        current.current.refreshed(nextProject, nextPage);
        publish();
    });
    return visible?.session === input.session ? visible : null;
}
