import { readDocument, type ScreenDocument } from '@w3d/screen-core';
import { requestData } from '../../../../api/client';
import type { DashboardServices } from './prepare';

export const dashboardTransport: Pick<DashboardServices, 'template' | 'validateReference' | 'blueprint'> = {
    blueprint: (reference, signal) => requestData('/project-template/scene-blueprint', { params: { key: reference.blueprintRef, sourceHash: reference.sourceHash }, signal }),
    template: async (reference, dataMode, signal) => {
        const result = await requestData<{ content: ScreenDocument }>('/project-template/layout-page', { params: { ...reference, dataMode }, signal });
        return readDocument(result.content);
    },
    validateReference: async (reference, signal) => {
        const library = await requestData<{ version: string; pages: Array<{ family: string; key: string; version: number; contentHash: string }> }>('/project-template/layout-library', { signal });
        if (library.version !== reference.catalogVersion || !library.pages.some(page => page.family === reference.family && page.key === reference.key && page.version === reference.version && page.contentHash === reference.contentHash)) throw new Error('参考模板版本已变化，请重新生成页面方案');
    }
};
