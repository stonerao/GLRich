import { requestData } from './client';
import type { ProjectPage } from './projects';
import { record } from '@w3d/screen-core';

export interface RemoteTargetComponent {
    id: string;
    title: string;
    triggers?: { key: string; label: string }[];
}

export const fetchRemoteComponents = (projectId: string, pageUid: string, signal?: AbortSignal) =>
    requestData<RemoteTargetComponent[]>('/project/page/components', { params: { projectId, pageUid }, signal });

export function remoteDisplayPages(pages: ProjectPage[] = []) {
    return pages.filter((page) => {
        if (page.pageRole === 'control') return false;
        try {
            const content = typeof page.contentJson === 'string' ? JSON.parse(page.contentJson) : page.contentJson;
            const canvas = record(record(content).editCanvasConfig);
            return Boolean(record(canvas.demoMode).enabled);
        } catch {
            return false;
        }
    });
}
