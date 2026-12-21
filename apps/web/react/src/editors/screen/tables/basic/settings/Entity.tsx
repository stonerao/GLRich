import { FieldRow, Select } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../../charts/Fields';
import { text } from '../../../charts/schema';
import { TableFields } from '../../Fields';
import { RecordSettings } from './Records';

export function EntitySettings({ option, edit }: { option: DataRecord; edit: EditOption }) {
    return <><RecordSettings option={option} edit={edit} detail />
        <ChartSection title="实体详情">
            <FieldRow label="详情标识"><Select label="详情标识" value={String(option.detailIdentity || 'entity')} options={[
                { value: 'entity', label: '实体的最新记录' }, { value: 'record', label: '独立事件记录' }
            ]} onValueChange={value => edit(draft => { draft.detailIdentity = value; draft.selectionMode = value === 'record' ? 'records' : 'entities'; })} /></FieldRow>
            {option.detailIdentity === 'record' && <ChartFields option={option} edit={edit} fields={[text('detailLabelField', '事件显示名称字段')]} />}
            <details><summary>属性与指标</summary><TableFields path="detailFields" value={Array.isArray(option.detailFields) ? option.detailFields : []} change={value => edit(draft => { draft.detailFields = value; })} /></details>
            <details><summary>关联资源</summary><TableFields path="resourceFields" value={Array.isArray(option.resourceFields) ? option.resourceFields : []} change={value => edit(draft => { draft.resourceFields = value; })} /></details>
            <p className="muted">实体按可信时间取最新值，事件按唯一记录标识选择。资源地址来自数据源，可打开 HTTP／HTTPS 资源。</p>
        </ChartSection>
    </>;
}
