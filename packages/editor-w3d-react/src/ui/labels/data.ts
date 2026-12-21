import { Label3D } from '@w3d/components/Label3D';
import { asRecord, type Config } from '../../core/index.js';

export interface LabelRow { key: string; value: Config }
export const labelDefaults = Label3D.defaultConfig as Config;
export const labelPresets = Label3D.templatePresets as Record<string, Config>;
export function newLabel(labels: Config[]): Config {
    const ids = new Set(labels.map(row => String(row.id))); let index = 1;
    while (ids.has('label_' + index)) index++;
    return { id: 'label_' + index, label: '标签 ' + index, position: { x: 0, y: 0, z: 0 }, config: { renderMode: 'sprite', autoSize: true, size: 1, width: 2, height: 1, textColor: '#ffffff', backgroundColor: 'rgba(0, 0, 0, 0.7)', center: { x: 0.5, y: 0 } } };
}
export function prepareLabels(value: unknown): LabelRow[] {
    return (Array.isArray(value) ? structuredClone(value) as Config[] : []).map(value => ({ key: crypto.randomUUID(), value }));
}
export function layoutDraft(config: Config): Config {
    return structuredClone({ globalConfig: { ...asRecord(labelDefaults.globalConfig), ...asRecord(config.globalConfig) }, layout: { ...asRecord(labelDefaults.layout), ...asRecord(config.layout) }, aggregation: { ...asRecord(labelDefaults.aggregation), ...asRecord(config.aggregation) }, contextKey: config.contextKey ?? '' });
}
export function validateLabels(config: Config, patch: Config): void {
    const labels = patch.labels ?? config.labels ?? [], ids = new Set<string>();
    for (const row of labels as Config[]) {
        const id = String(row.id ?? '').trim();
        if (!id) throw new Error('标签 ID 不能为空');
        if (ids.has(id)) throw new Error('标签 ID 重复：' + id);
        ids.add(id);
        if (!String(row.label ?? '').trim()) throw new Error('标签文字不能为空：' + id);
        const position = asRecord(row.position);
        if (!['x', 'y', 'z'].every(axis => Number.isFinite(position[axis] ?? 0))) throw new Error('标签坐标必须为有限数值：' + id);
    }
    const base = { ...labelDefaults, ...config, ...layoutDraft(config) };
    // 复用 SDK 校验，离线或尚未挂载时也不能写入无效的卡片与布局。
    Label3D.prototype.validateConfig.call({ config: base, globalConfig: base.globalConfig } as Label3D, patch);
}
export function contentPatch(rows: Config[], texts: Record<string, string>): Config[] {
    return rows.map((row, index) => {
        const text = texts[String(index)]; if (text === undefined) return row;
        const content: unknown = JSON.parse(text);
        if (!content || typeof content !== 'object' || Array.isArray(content)) throw new Error('卡片内容必须为 JSON 对象');
        return { ...row, content };
    });
}
