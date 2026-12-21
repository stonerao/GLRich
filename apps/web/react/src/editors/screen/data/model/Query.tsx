import { useState } from 'react';
import { record, type DataRecord } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, NumericField, SearchSelect, Select, Switch, type SelectOption } from '@w3d/ui';
import { MapFields } from '../parameters/Map';
import { TypedValue } from '../TypedValue';
import { MODEL_COMPLETE_RESULT_LIMIT } from './limits';
import '../styles.css';

const operators = [['EQ', '等于'], ['NE', '不等于'], ['GT', '大于'], ['GTE', '大于等于'], ['LT', '小于'], ['LTE', '小于等于'], ['IN', '属于'], ['NOT_IN', '不属于'], ['BETWEEN', '区间'], ['IS_NULL', '为空'], ['IS_NOT_NULL', '非空'], ['CONTAINS', '包含文本'], ['LIKE', '匹配文本']];
function QueryField({ label, value, options, allowManual, change }: {
    label: string;
    value: unknown;
    options?: readonly SelectOption[];
    allowManual?: boolean;
    change: (field: string) => void;
}) {
    const [manual, setManual] = useState(false);
    if (!options?.length)
        return <CommitTextField label={label} value={value} placeholder="模型原字段名" onValueCommit={change} />;
    const current = String(value ?? '');
    const choices = [...options];
    if (current && !choices.some(option => option.value === current))
        choices.push({ value: current, label: current + ' · 当前引用，未在可选字段中找到' });
    const selection = <SearchSelect label={label} value={current} options={choices} placeholder="选择模型字段" onValueChange={change} />;
    if (!allowManual) return selection;
    return <div className="screen-model-field">{manual ? <CommitTextField label={label} value={value} placeholder="模型原字段名" onValueCommit={change} /> : selection}
        <Button size="sm" variant="ghost" aria-label={(manual ? '选择' : '手动输入') + label} onClick={() => setManual(!manual)}>{manual ? '选择字段' : '手动输入'}</Button></div>;
}

export function ModelQueryFields({ config, change, labelPrefix = '图层模型', parameters = true, filtering = true, fieldOptions, allowManualFields = false, allowCompleteResult = false, respectCompleteResult = false }: { config: DataRecord; change: (next: DataRecord) => void; labelPrefix?: string; parameters?: boolean; filtering?: boolean; fieldOptions?: readonly SelectOption[]; allowManualFields?: boolean; allowCompleteResult?: boolean; respectCompleteResult?: boolean }) {
    const filters = (Array.isArray(config.filters) ? config.filters : []).map(record), order = (Array.isArray(config.orderBy) ? config.orderBy : []).map(record), aliases = record(config.fieldAliasMap), pagination = record(config.pagination);
    const editFilter = (i: number, patch: DataRecord) => change({ ...config, filters: filters.map((value, index) => index === i ? { ...value, ...patch } : value) });
    return <div className="svg3d-model-query screen-model-query">{parameters && <><h4>查询参数</h4><MapFields label={labelPrefix + '参数'} value={config.parameters} change={parameters => change({ ...config, parameters })} /></>}
        {filtering && <><h4>筛选条件</h4>{filters.map((filter, i) => {
            const operator = String(filter.operator || 'EQ'), list = Array.isArray(filter.value) ? filter.value : [], kind = operator.toUpperCase().replace(/[\s_-]/g, ''), multiple = ['IN', 'NOTIN', 'BETWEEN'].includes(kind), empty = ['ISNULL', 'ISNOTNULL'].includes(kind), choices = operators.map(([value, label]) => ({ value, label }));
            if (!choices.some(choice => choice.value === operator)) choices.push({ value: operator, label: '当前：' + operator });
            return <section className="svg3d-query-row" key={i}><FieldRow label={'条件 ' + (i + 1)}><QueryField label={'筛选字段 ' + (i + 1)} value={filter.field} options={fieldOptions} allowManual={allowManualFields} change={field => editFilter(i, { field })} /></FieldRow>
                <div className="svg3d-actions screen-template-actions"><Select label={'筛选逻辑 ' + (i + 1)} value={String(filter.logic || 'AND')} options={[{ value: 'AND', label: '并且' }, { value: 'OR', label: '或者' }]} onValueChange={logic => editFilter(i, { logic })} /><Select label={'筛选运算 ' + (i + 1)} value={operator} options={choices} onValueChange={next => editFilter(i, { operator: next, value: next === 'BETWEEN' ? list.length === 2 ? list : [null, null] : ['IN', 'NOT_IN'].includes(next) ? list : multiple ? null : filter.value })} /></div>
                {!empty && (multiple ? <div>{list.map((value, index) => <div className="svg3d-actions screen-template-actions" key={index}><TypedValue label={'筛选值 ' + (i + 1) + '-' + (index + 1)} value={value} change={next => editFilter(i, { value: list.map((entry, at) => at === index ? next : entry) })} />{kind !== 'BETWEEN' && <Button size="sm" onClick={() => editFilter(i, { value: list.filter((_, at) => at !== index) })}>移除值</Button>}</div>)}{kind !== 'BETWEEN' && <Button size="sm" onClick={() => editFilter(i, { value: [...list, null] })}>添加筛选值</Button>}</div> : <div className="svg3d-actions screen-template-actions"><TypedValue label={'筛选值 ' + (i + 1)} value={filter.value} change={value => editFilter(i, { value })} /></div>)}
                <Button size="sm" variant="ghost" onClick={() => change({ ...config, filters: filters.filter((_, index) => index !== i) })}>删除条件 {i + 1}</Button></section>;
        })}<Button size="sm" onClick={() => change({ ...config, filters: [...filters, { field: '', operator: 'EQ', value: null, logic: 'AND' }] })}>添加筛选条件</Button>
        <h4>排序</h4>{order.map((value, i) => <div className="svg3d-actions screen-template-actions" key={i}><QueryField label={'排序字段 ' + (i + 1)} value={value.field} options={fieldOptions} allowManual={allowManualFields} change={field => change({ ...config, orderBy: order.map((entry, at) => at === i ? { ...entry, field } : entry) })} /><Select label={'排序方向 ' + (i + 1)} value={String(value.direction || 'ASC')} options={[{ value: 'ASC', label: '升序' }, { value: 'DESC', label: '降序' }]} onValueChange={direction => change({ ...config, orderBy: order.map((entry, at) => at === i ? { ...entry, direction } : entry) })} /><Button size="sm" onClick={() => change({ ...config, orderBy: order.filter((_, at) => at !== i) })}>删除排序</Button></div>)}<Button size="sm" onClick={() => change({ ...config, orderBy: [...order, { field: '', direction: 'ASC' }] })}>添加排序</Button>
        </>}<h4>字段别名</h4>{Object.entries(aliases).map(([field, alias], i) => <div className="svg3d-actions screen-template-actions" key={field}><CommitTextField label={'别名字段 ' + (i + 1)} value={field} onValueCommit={next => { if (!next.trim() || next !== field && Object.hasOwn(aliases, next)) return; const value = { ...aliases }; delete value[field]; value[next] = alias; change({ ...config, fieldAliasMap: value }); }} /><CommitTextField label={'字段别名 ' + (i + 1)} value={alias} onValueCommit={next => change({ ...config, fieldAliasMap: { ...aliases, [field]: next } })} /><Button size="sm" onClick={() => { const value = { ...aliases }; delete value[field]; change({ ...config, fieldAliasMap: value }); }}>删除别名</Button></div>)}<Button size="sm" onClick={() => { let i = Object.keys(aliases).length + 1; while (Object.hasOwn(aliases, 'field' + i)) i++; change({ ...config, fieldAliasMap: { ...aliases, ['field' + i]: '' } }); }}>添加字段别名</Button>
        <h4>分页</h4>{allowCompleteResult && <FieldRow label="完整读取结果"><Switch aria-label={labelPrefix + '完整读取结果'} checked={config.completeResult === true} onCheckedChange={completeResult => change({ ...config, completeResult })} /></FieldRow>}
        {(allowCompleteResult || respectCompleteResult) && config.completeResult === true ? <p className="muted">一次读取完整结果，最多 {MODEL_COMPLETE_RESULT_LIMIT} 条；超过上限时请增加筛选条件或改用分页。每次刷新会重新读取。{!allowCompleteResult && '读取方式可在上方模型查询配置中修改。'}</p> : <><FieldRow label="启用分页"><Switch aria-label={labelPrefix + '启用分页'} checked={config.pagination !== undefined && config.pagination !== null} onCheckedChange={enabled => change({ ...config, pagination: enabled ? { page: 1, pageSize: 100, countTotal: true } : undefined })} /></FieldRow>
        {config.pagination !== undefined && config.pagination !== null ? <>{(['page', 'pageSize'] as const).map(key => <FieldRow key={key} label={key === 'page' ? '页码' : '每页条数'}><NumericField aria-label={labelPrefix + (key === 'page' ? '页码' : '每页条数')} min={1} max={key === 'pageSize' ? 10000 : undefined} step={1} value={Number(pagination[key] ?? (key === 'page' ? 1 : 100))} onValueCommit={value => change({ ...config, pagination: { ...pagination, [key]: value } })} /></FieldRow>)}<FieldRow label="统计总条数"><Switch aria-label={labelPrefix + '统计总条数'} checked={pagination.countTotal !== false} onCheckedChange={countTotal => change({ ...config, pagination: { ...pagination, countTotal } })} /></FieldRow></> : <p className="muted">未配置分页时，默认读取第 1 页，最多 100 条。</p>}</>}
        <p className="muted">筛选使用模型原字段名，数值 0 与文本 0 分别保留。参数、筛选、排序、别名和分页在确认配置后一起保存。</p>
    </div>;
}
