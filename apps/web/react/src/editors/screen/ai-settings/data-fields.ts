import { record, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { fetchModel, fetchModels, type SavedModel } from '../../../api/models';
import { modelArray, selectDataModel } from '../data/model/selection';
import { analysisModelMode } from '../data/model/analysis-fields';
import { channelModelConfig } from '../data/model/field-settings/model';
import { modelBindingFields, modelFieldChoices, modelVisualChannels } from '../data/model/constraints';
import { canChangeSourceMode, sourceModePatch } from '../data/mode';
import { sourceMode } from '../data/request';
import type { SettingChange, SettingField } from './model';

const modelLabel = (model: SavedModel) => [model.modelName, model.groupName].filter(Boolean).join(' · ').slice(0, 150);
const modelConfig = (model: SavedModel) => {
    if (typeof model.modelConfig !== 'string') return record(model.modelConfig);
    try { return record(JSON.parse(model.modelConfig)); } catch { return {}; }
};
const modelFieldOptions = (model: SavedModel) => modelArray(model.fields ?? modelConfig(model).fields)
    .filter(field => typeof field.fieldName === 'string' && field.visible !== 0 && field.visible !== false)
    .map(field => ({ value: String(field.fieldName), label: field.fieldAlias ? String(field.fieldAlias) + ' · ' + field.fieldName : String(field.fieldName),
        dataType: field.dataType ?? field.fieldType }));

export async function requestSettingsFields(request: DataRecord, component: ScreenComponent, signal: AbortSignal): Promise<SettingField[]> {
    const mode = sourceMode(request), config = record(request.dataModelConfig), modelId = String(config.modelId || '');
    if (!canChangeSourceMode(component, 3, mode)) return [];
    const [list, model] = await Promise.all([
        fetchModels({ pageNum: 1, pageSize: 40, status: 1 }, signal),
        mode === 3 && modelId ? fetchModel(modelId, signal) : undefined,
    ]);
    const models = model && !list.records.some(entry => entry.id === model.id) ? [model, ...list.records] : list.records;
    const unique = models.filter(item => models.filter(other => modelLabel(other) === modelLabel(item)).length === 1);
    const fields: SettingField[] = [];
    if (unique.length) fields.push({
        label: '绑定数据模型', kind: 'choice', current: model ? modelLabel(model) : undefined, choices: unique.map(modelLabel),
        write(draft, value) {
            const selected = unique.find(item => modelLabel(item) === value);
            if (!selected) throw Error('未找到该数据模型');
            if (mode === 3 && modelId === selected.id) return;
            Object.assign(draft, sourceModePatch(draft, 3, component));
            draft.dataModelConfig = selectDataModel(record(draft.dataModelConfig), selected);
        },
    });
    if (!model || analysisModelMode(component)) return fields;
    const channels = modelVisualChannels(component), mapping = record(config.encodeMapping), options = modelFieldOptions(model);
    for (const channel of channels) {
        const choices = modelFieldChoices(options, channel.type, [], []).filter(option => option.label.length <= 160).slice(0, 60);
        if (!choices.length) continue;
        const current = modelBindingFields(mapping[channel.key]);
        fields.push({
            label: '绑定字段 · ' + channel.name, kind: 'choice',
            current: current.map(value => choices.find(item => item.value === value)?.label ?? value).join('、'),
            choices: choices.map(item => item.label),
            write(draft, value) {
                const selected = choices.find(item => item.label === value), dataModel = record(draft.dataModelConfig);
                if (!selected || dataModel.modelId !== modelId) throw Error('请先应用新的数据模型，再按新模型字段生成映射。');
                draft.dataModelConfig = channelModelConfig({
                    ...dataModel, selectFields: undefined, encodeMapping: { ...record(dataModel.encodeMapping), [channel.key]: channel.multiple ? [selected.value] : selected.value },
                }, channels);
            },
        });
    }
    return fields;
}

export async function verifyRequestSettings(request: DataRecord, changes: SettingChange[], signal: AbortSignal) {
    const sourceChanged = changes.some(change => change.label === '绑定数据模型');
    const channels = changes.filter(change => change.label.startsWith('绑定字段 · '));
    if (!sourceChanged && !channels.length) return;
    const config = record(request.dataModelConfig);
    const model = await fetchModel(String(config.modelId), signal);
    if (model.status === 0) throw Error('该数据模型已停用');
    if (sourceChanged && !changes.some(change => change.label === '绑定数据模型' && change.value === modelLabel(model))) throw Error('数据模型名称已变化，请重新生成修改建议。');
    const fields = modelFieldOptions(model);
    if (channels.some(channel => !fields.some(field => field.label === channel.value))) throw Error('数据模型字段已变化，请重新生成修改建议。');
}
