import { locateComponents, record, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { datasetModePatch, resetKLineSourceInterval, sourceModePatch } from '../mode';
import { sourceMode } from '../request';

export function datasetText(value: unknown, html = false) {
    return html ? String(value ?? '') : JSON.stringify(value, null, 2) ?? '';
}

export function parseDatasetText(text: string, html = false): unknown {
    return html ? text : text.trim() ? JSON.parse(text) : undefined;
}

export function acceptsDatasetFile(file: Pick<File, 'name' | 'type'>) {
    return /\.(json|txt)$/i.test(file.name) || ['application/json', 'text/plain'].includes(file.type);
}

export function commitDataset(input: { session: ScreenSession; base: ScreenComponent; value: unknown; allowTypeChange: boolean; toStatic: boolean; keepModelFields?: boolean; capturedModelResult?: boolean }) {
    const { session, base, value, allowTypeChange, toStatic, keepModelFields = false, capturedModelResult = false } = input;
    const location = locateComponents(session.getSnapshot().document).find(item => item.component.id === base.id);
    if (!location) throw Error('组件已被移除');
    if (location.component.option.dataset !== base.option.dataset || location.component.request !== base.request) throw Error('数据或请求配置已改变，请重新打开编辑器');
    if (typeof value !== typeof base.option.dataset && !allowTypeChange) throw Error('请确认变更数据类型');
    session.updateComponent(base.id, draft => {
        draft.option.dataset = structuredClone(value);
        if ((draft.key || draft.chartConfig?.key) === 'KLine' && (toStatic || sourceMode(base.request) === 0 && JSON.stringify(value) !== JSON.stringify(base.option.dataset))) resetKLineSourceInterval(draft);
        if (toStatic) Object.assign(draft.option, datasetModePatch(base));
        if (toStatic || Object.hasOwn(record(draft.request), 'staticDataset')) draft.request = {
            ...record(draft.request),
            ...(toStatic ? keepModelFields ? { requestDataType: 0 } : sourceModePatch(record(draft.request), 0, base) : {}),
            staticDataset: structuredClone(value)
        };
        if (sourceMode(base.request) === 3) {
            const request = { ...record(draft.request) };
            const modelId = record(request.dataModelConfig).modelId;
            if (!toStatic && capturedModelResult && typeof modelId === 'string' && modelId) request.offlineModelSnapshotId = modelId;
            else delete request.offlineModelSnapshotId;
            draft.request = request;
        }
    }, { label: '修改组件数据内容' });
}
