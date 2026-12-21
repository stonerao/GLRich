import { useEffect, useState } from 'react';
import { Textarea } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { color, number, select, text, toggle } from '../../charts/schema';
import { treeDataset } from '../tree-data';

export function TreeSettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const [raw, setRaw] = useState<string | null>(null), [error, setError] = useState('');
    useEffect(() => { setRaw(null); setError(''); }, [option.dataset]);
    return <><ChartSection title="树形基础配置"><ChartFields option={option} edit={edit} fields={[
        toggle('filterable', '可搜索'), toggle('multiple', '多选', false), toggle('clearable', '可清除'), toggle('cascade', '级联选择'), toggle('leafOnly', '仅叶子节点', false),
        toggle('defaultExpandAll', '默认展开全部', false), toggle('enabled', '启用'), toggle('showAll', '显示全部'), ...(option.showAll ? [text('allLabel', '全部文本', '全部')] : []),
        text('fieldMapping.id', 'ID字段', 'id'), text('fieldMapping.label', '名称字段', 'label'), text('fieldMapping.parentId', '父ID字段', 'parentId')
    ]} /></ChartSection><ChartSection title="树形样式配置"><ChartFields option={option} edit={edit} fields={[
        { ...color('textColor', '文字颜色'), solidOnly: true }, { ...number('fontSize', '字号', 14, 10, 32), nullable: true }, select('fontWeight', '字重', [['400', '正常'], ['500', '中等'], ['700', '加粗']]),
        { ...color('borderColor', '边框颜色'), solidOnly: true }, { ...number('borderWidth', '边框宽度', 1, 0, 10), nullable: true }, { ...number('borderRadius', '圆角', 4, 0, 20), nullable: true }, { ...color('bgColor', '背景颜色'), solidOnly: true }
    ]} /></ChartSection><ChartSection title="树形静态数据"><Textarea aria-label="树形数据 JSON" rows={10} value={raw ?? JSON.stringify(treeDataset(option.dataset), null, 2) ?? ''} onChange={event => {
        const value = event.target.value; setRaw(value);
        try { const data: unknown = JSON.parse(value); if (!Array.isArray(data)) throw Error('树形数据必须是数组'); edit(draft => { draft.dataset = data; }); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 尚未完整'); }
    }} />{error && <p role="alert">{error}</p>}</ChartSection></>;
}
