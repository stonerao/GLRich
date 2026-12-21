import type { DataRecord } from './types.js';

export const draftBiSourceKey = '__w3dDraftBiSourceV1';

const mappingKeys = ['fields', 'dimensions', 'filterFields', 'labels', 'rowKey', 'recordColumns', 'columns', 'tableMode', 'aggregate', 'unit', 'timeZone', 'intervalRows'] as const;
const sourceKeys = [...mappingKeys, 'dataset', 'dataMode', 'updatedAt', 'analysisSourcePaused', 'tableSourcePaused'] as const;
const chartKeys = ['analysisMode', 'binCount', 'calendarYear', 'paretoThreshold', 'pageSize', 'selectionMode',
    'interactionScope', 'filterScope', 'timeScope', 'timeFilter'] as const;
type Snapshot = { option: DataRecord; request: DataRecord; chartSettings?: DataRecord };
type Backup = { version: 1; local?: Snapshot; query?: DataRecord };

function object(value: unknown): DataRecord {
    return value && typeof value === 'object' && !Array.isArray(value) ? value as DataRecord : {};
}

function pick(source: DataRecord, keys: readonly string[]): DataRecord {
    return Object.fromEntries(keys.filter(key => Object.hasOwn(source, key)).map(key => [key, structuredClone(source[key])]));
}

function restore(target: DataRecord, source: DataRecord, keys: readonly string[]) {
    for (const key of keys) {
        if (Object.hasOwn(source, key)) target[key] = structuredClone(source[key]);
        else delete target[key];
    }
}

function stable(value: unknown): string {
    if (Array.isArray(value)) return '[' + value.map(stable).join(',') + ']';
    if (value && typeof value === 'object') return '{' + Object.entries(value).filter(([, item]) => item !== undefined).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => JSON.stringify(key) + ':' + stable(item)).join(',') + '}';
    return JSON.stringify(value) ?? 'null';
}

export function draftBiSource(option: DataRecord): Backup | undefined {
    const value = object(object(option.biQuery)[draftBiSourceKey]);
    return value.version === 1 ? value as Backup : undefined;
}

export function draftSourceMatches(option: DataRecord, request: DataRecord) {
    const local = draftBiSource(option)?.local;
    return !local || stable(request) === stable({ requestDataType: 0 });
}

function setBackup(option: DataRecord, backup: Backup, enabled: boolean) {
    option.biQuery = { ...{ enabled: false, accessCode: '', params: {}, recordFields: [] }, ...object(option.biQuery), enabled, [draftBiSourceKey]: backup };
}

export function enableBiSource(option: DataRecord, request: DataRecord, restorePreviousMapping = true, preserveChartSettings = false) {
    const backup = structuredClone(draftBiSource(option) || { version: 1 as const });
    if (backup.local) throw Error('请先恢复或放弃已有的来源备份');
    backup.local = { option: pick(option, sourceKeys), request: structuredClone(request),
        ...(preserveChartSettings ? { chartSettings: pick(option, chartKeys) } : {}) };
    if (restorePreviousMapping && backup.query) restore(option, backup.query, mappingKeys);
    setBackup(option, backup, true);
    option.dataset = null; option.updatedAt = ''; option.dataMode = 'bound';
    delete option.analysisSourcePaused; delete option.tableSourcePaused;
    for (const key of Object.keys(request)) delete request[key];
    request.requestDataType = 0;
}

export function pauseBiSource(option: DataRecord) {
    if (!object(option.biQuery).enabled) return;
    const backup = structuredClone(draftBiSource(option) || { version: 1 as const });
    backup.query = pick(option, mappingKeys);
    setBackup(option, backup, false);
}

export function disableBiSource(option: DataRecord, request: DataRecord, kind: 'analysis' | 'table', action: 'restore' | 'keep' = 'restore') {
    const backup = structuredClone(draftBiSource(option) || { version: 1 as const });
    if (object(option.biQuery).enabled) backup.query = pick(option, mappingKeys);
    if (action === 'restore' && backup.local) {
        const local = backup.local;
        restore(option, local.option, sourceKeys);
        if (local.chartSettings) restore(option, local.chartSettings, chartKeys);
        for (const key of Object.keys(request)) delete request[key];
        Object.assign(request, structuredClone(local.request));
        const pauseKey = kind === 'table' ? 'tableSourcePaused' : 'analysisSourcePaused';
        const wasPaused = ['sample', 'pending'].includes(String(option.dataMode)) && option[pauseKey] === true;
        if (Number(request.requestDataType ?? 0) !== 0 && !wasPaused) {
            option.dataMode = 'pending';
            option[pauseKey] = true;
        }
        delete backup.local;
    } else {
        option.dataset = null; option.updatedAt = ''; option.dataMode = 'pending';
        option[kind === 'table' ? 'tableSourcePaused' : 'analysisSourcePaused'] = true;
    }
    setBackup(option, backup, false);
}

export function discardDraftSource(option: DataRecord) {
    const backup = structuredClone(draftBiSource(option));
    if (!backup) return;
    delete backup.local;
    setBackup(option, backup, Boolean(object(option.biQuery).enabled));
}

export function applyBiSource(target: DataRecord, source: DataRecord) {
    restore(target, source, [...sourceKeys, 'biQuery']);
}

export function applySourceRequest(target: DataRecord, source: DataRecord) {
    for (const key of Object.keys(target)) delete target[key];
    Object.assign(target, structuredClone(source));
}

export function withoutDraftBiSourceFromComponents(components: unknown[]): unknown[] {
    const copy = structuredClone(components);
    const visit = (items: unknown[]) => {
        for (const item of items) {
            const component = object(item), query = object(object(component.option).biQuery);
            delete query[draftBiSourceKey];
            if (Array.isArray(component.groupList)) visit(component.groupList);
            if (Array.isArray(component.childrenList)) visit(component.childrenList);
        }
    };
    visit(copy);
    return copy;
}
