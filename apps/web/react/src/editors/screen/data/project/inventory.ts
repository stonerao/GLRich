import { projectDataSources, readDocument, record, walkComponents, type DataRecord, type ProjectDataSource, type ScreenDocument } from '@w3d/screen-core';
import type { Project } from '../../../../api/projects';
import { httpDefaults } from '../http-defaults';
import { pondItems } from '../pond/model';
import { resolvePondRequest, sourceMode } from '../request';

export interface SourceUsage { pageUid: string; pageName: string; componentId: string; componentName: string }
export interface SourceEntry { key: string; name: string; kind: string; uses: SourceUsage[]; source?: ProjectDataSource; http?: DataRecord }

function portableHttp(request: DataRecord, global: DataRecord) {
    const { origin, headers } = httpDefaults(request, global), params = record(request.requestParams);
    return {
        requestDataType: 1, requestHttpType: request.requestHttpType || 'get', requestUrl: origin + String(request.requestUrl || ''),
        requestParams: { ...params, Header: { ...headers, ...record(params.Header) } },
        ...(request.requestParameterDefinitions !== undefined ? { requestParameterDefinitions: request.requestParameterDefinitions } : {}),
        requestContentType: request.requestContentType ?? 0, requestParamsBodyType: request.requestParamsBodyType || 'none',
        ...(request.requestSQLContent !== undefined ? { requestSQLContent: request.requestSQLContent } : {}),
        requestHttpDefaults: {}, requestInterval: request.requestInterval ?? global.requestInterval ?? 0,
        requestIntervalUnit: (request.requestInterval == null ? global.requestIntervalUnit : request.requestIntervalUnit) || 'second',
    };
}

function signature(value: unknown) {
    return JSON.stringify(value, (_key, item) => item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b))) : item);
}

export function projectInventory(project: Project, currentPage: string, draft: ScreenDocument) {
    const entries = new Map<string, SourceEntry>(), errors: string[] = [];
    function entry(key: string, name: string, kind: string, http?: DataRecord, source?: ProjectDataSource) {
        let item = entries.get(key);
        if (!item) { item = { key, name, kind, http, source, uses: [] }; entries.set(key, item); }
        return item;
    }
    const addSource = (s: ProjectDataSource) => entry('project/' + s.id, s.name, '项目接口', s.request, s);
    project.projectDataSources?.forEach(addSource);
    for (const page of project.pages || []) {
        let document: ScreenDocument;
        try { document = page.pageUid === currentPage ? draft : readDocument(page.contentJson || '{}'); }
        catch { errors.push(page.pageName); continue; }
        const global = document.requestGlobalConfig;
        projectDataSources(global).forEach(addSource);
        const ponds = new Map(pondItems(global).map(item => [item.dataPondId, item]));
        const pond = (id: unknown) => {
            const item = ponds.get(id);
            let http: DataRecord | undefined;
            if (item) {
                try {
                    const leaf = resolvePondRequest({ requestDataType: 2, requestDataPondId: id }, global);
                    if (sourceMode(leaf) === 1) http = portableHttp(leaf, global);
                } catch { /* 保留失效的引用，便于定位组件。 */ }
            }
            return entry(JSON.stringify(['pond', page.pageUid, id]), String(item?.dataPondName || '失效的公共接口'), '页面公共接口', http);
        };
        ponds.forEach(item => pond(item.dataPondId));
        for (const component of walkComponents(document.componentList)) {
            const request = record(component.request), mode = sourceMode(request);
            let item: SourceEntry;
            const query = record(component.option?.biQuery);
            if (query.enabled && query.accessCode) item = entry(JSON.stringify([4, query.accessCode]), String(query.accessName || query.accessCode), '数据集');
            else if (mode === 5) item = entries.get('project/' + request.projectDataSourceId) ?? entry('project/' + request.projectDataSourceId, '失效的项目接口', '项目接口');
            else if (mode === 2) item = pond(request.requestDataPondId);
            else if (mode === 1) {
                const http = portableHttp(request, global);
                item = entry('http/' + signature(http), http.requestUrl || '未填写接口地址', '组件直连', http);
            } else if (mode === 3 || mode === 4) {
                const config = record(mode === 3 ? request.dataModelConfig : request.dataAccessConfig);
                const id = mode === 3 ? config.modelId : config.accessCode ?? request.requestDataAccessCode;
                item = entry(JSON.stringify([mode, id]), String(config.modelName || config.accessName || id || '未选择数据集'), mode === 3 ? '数据模型' : '数据集');
            } else continue;
            item.uses.push({ pageUid: page.pageUid, pageName: page.pageName, componentId: component.id, componentName: String(component.chartConfig?.title || component.key || component.id) });
        }
    }
    return { entries: [...entries.values()], errors };
}
