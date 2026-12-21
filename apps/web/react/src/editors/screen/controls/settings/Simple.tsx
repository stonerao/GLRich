import { FieldRow, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { number, select, text } from '../../charts/schema';
import { DefaultChoice } from './Options';

export function SimpleControlSettings({ kind, option, edit }: { kind: string; option: DataRecord; edit: EditOption }) {
    const sizes = [2, 4, 8, 10, 20].map(value => ({ value: String(value), label: String(value) }));
    if (!sizes.some(item => item.value === String(option.pageSize))) sizes.push({ value: String(option.pageSize), label: '当前：' + String(option.pageSize) });
    if (kind === 'InputsInput') return <ChartSection title="输入框配置"><ChartFields option={option} edit={edit} fields={[text('dataset', '默认值')]} /></ChartSection>;
    if (kind === 'InputsTab') return <ChartSection title="标签页配置"><ChartFields option={option} edit={edit} fields={[select('tabType', '标签类型', [['bar', '线条'], ['segment', '分段']])]} /><DefaultChoice option={option} field="tabLabel" tab edit={edit} /></ChartSection>;
    return <ChartSection title="分页配置"><ChartFields option={option} edit={edit} fields={[{ ...number('pageValue', '默认页码', 1), nullable: true }, { ...number('dataset', '页数', 10), nullable: true }]} />
        <FieldRow label="分页"><Select label="分页" value={String(option.pageSize)} options={sizes} onValueChange={value => edit(draft => { draft.pageSize = Number(value); })} /></FieldRow>
    </ChartSection>;
}
