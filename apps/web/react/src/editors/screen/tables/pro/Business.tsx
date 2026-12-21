import { Button, FieldRow, Select, Switch } from '@w3d/ui';
import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { ChartFields, ChartSection, type EditOption } from '../../charts/Fields';
import { select, text, toggle } from '../../charts/schema';

export function ProFieldSelect({ option, edit, path, label, clearValue = '' }: { option: DataRecord; edit: EditOption; path: string; label: string; clearValue?: string | null }) {
    let stored: unknown = option;
    for (const part of path.split('.')) stored = record(stored)[part];
    const value = String(stored ?? ''), columns = (Array.isArray(option.columns) ? option.columns : []).map(record);
    const choices = [{ value: '', label: '未选择' }, ...columns.map(column => ({ value: String(column.key), label: String(column.title || column.key) }))];
    if (value && !choices.some(choice => choice.value === value)) choices.push({ value, label: '当前：' + value });
    return <FieldRow label={label}><Select label={label} value={value} placeholder="未选择" options={choices} onValueChange={next => edit(draft => writePath(draft, path.split('.'), next === '' ? clearValue : next))} /></FieldRow>;
}

export function ProBusiness({ option, edit }: { option: DataRecord; edit: EditOption }) {
    const statusRules = Array.isArray(option.statusRules) ? option.statusRules : [];
    return <ChartSection title="业务状态与阅读">
        <ChartFields option={option} edit={edit} fields={[toggle('readingControls', '阅读控制', false), select('dataMode', '数据模式', [['sample', '示例数据'], ['bound', '真实已绑定'], ['pending', '待接入']])]} />
        <ProFieldSelect option={option} edit={edit} path="rowKeyField" label="阅读记录键" />
        <ProFieldSelect option={option} edit={edit} path="entityField" label="实体字段" />
        <ChartFields option={option} edit={edit} fields={[text('interactionScope', '实体联动组'), select('selectionMode', '选择粒度', [['entities', '实体'], ['records', '唯一事件记录']], 'entities')]} />
        <FieldRow label="共享筛选"><Switch aria-label="共享筛选" checked={Boolean(option.filterFields)} onCheckedChange={enabled => edit(draft => {
            if (enabled) draft.filterFields = { entity: draft.entityField, record: draft.rowKeyField, status: draft.statusField };
            else { delete draft.filterFields; draft.filterScope = ''; draft.timeScope = ''; }
        })} /></FieldRow>
        {Boolean(option.filterFields) && <>
            <ChartFields option={option} edit={edit} fields={[text('filterScope', '筛选组')]} />
            {([['entity', '筛选实体'], ['label', '实体名称'], ['category', '筛选类别'], ['status', '筛选状态'], ['time', '筛选时间'], ['record', '筛选记录键']] as const).map(([field, label]) => <ProFieldSelect key={field} option={option} edit={edit} path={'filterFields.' + field} label={label} clearValue={null} />)}
            <ChartFields option={option} edit={edit} fields={[text('timeScope', '时间联动组'), select('timeFilter', '时间过滤', [['none', '不跟随'], ['range', '时间范围'], ['cursor', '截至游标']])]} />
        </>}
        <ProFieldSelect option={option} edit={edit} path="statusField" label="状态字段" />
        {Boolean(option.statusField) && <><div>{statusRules.map((_, index) => <div key={index}>
            <ChartFields option={option} edit={edit} prefix={['statusRules', index]} fields={[text('value', '来源状态'), text('label', '状态名称'), select('tone', '状态语义', [['normal', '正常'], ['warning', '关注'], ['danger', '告警'], ['offline', '离线'], ['unknown', '未知']])]} />
            <Button size="sm" onClick={() => edit(draft => { draft.statusRules = (Array.isArray(draft.statusRules) ? draft.statusRules : []).filter((_, position) => position !== index); })}>删除状态 {index + 1}</Button>
        </div>)}</div><Button size="sm" onClick={() => edit(draft => { draft.statusRules = [...(Array.isArray(draft.statusRules) ? draft.statusRules : []), { value: '', label: '', tone: 'unknown' }]; })}>添加状态</Button></>}
        <p className="muted">状态按明确映射展示。阅读控制支持暂停与逐行浏览，刷新时按唯一记录键保留位置。</p>
    </ChartSection>;
}
