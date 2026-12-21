import { record } from './tree.js';
import { walkComponents } from './serialization.js';
import type { DataRecord, ScreenDocument } from './types.js';

export interface ProjectDataSource {
    id: string;
    name: string;
    request: DataRecord;
}

export function projectDataSources(global: DataRecord): ProjectDataSource[] {
    return Array.isArray(global.projectDataSources) ? global.projectDataSources : [];
}

// 每个页面只携带实际引用的定义，发布快照、分享和独立导出都能自行解析。
export function syncProjectDataSources(document: ScreenDocument, catalog: readonly ProjectDataSource[]) {
    const global = document.requestGlobalConfig ??= {};
    const available = new Map([...projectDataSources(global), ...catalog].map(source => [source.id, source]));
    const used = new Set<string>();
    for (const component of walkComponents(document.componentList)) {
        const request = record(component.request);
        if (Number(request.requestDataType) === 5) used.add(String(request.projectDataSourceId));
    }
    const sources = [...available.values()].filter(source => used.has(source.id));
    if (!sources.length) delete global.projectDataSources;
    else global.projectDataSources = sources;
}
