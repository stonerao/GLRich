import { useEffect, useMemo, useRef, useState } from 'react';
import { biQueryRequestSchema, type BIColumn } from '@w3d/contracts/schemas';
import { Button, FieldRow, Input, Select, Switch, Textarea } from '@w3d/ui';
import { record, writePath, type DataRecord } from '@w3d/screen-core';
import { ChartSection, CommitInput, type EditOption } from '../../Fields';
import { FieldChecklist, StringListField } from '../fields-ui';
import type { AnalysisKind } from '../types';
import { analysisSchema, analysisSources, type AnalysisAccessSource } from './api';
import { queryError } from './errors';
import { querySourceAvailability } from './model';
import { applyBiSource, applySourceRequest, disableBiSource, discardDraftSource, draftBiSource, draftSourceMatches, enableBiSource } from './draft-source';
import { useDataDraftPending } from '../../pending';

export function QuerySettings({ kind, option, request, edit, editSource, disabledSourceChanges = false }: { kind: AnalysisKind | 'TablesBasic' | 'InputsSelect'; option: DataRecord; request?: DataRecord; edit: EditOption; editSource?: (update: (draft: DataRecord) => void, requestUpdate: (draft: DataRecord) => void) => void; disabledSourceChanges?: boolean }) {
    const query = record(option.biQuery), enabled = Boolean(query.enabled), accessCode = String(query.accessCode || ''), params = query.params || {}, remote = kind === 'InputsSelect';
    const accessId = typeof query.accessId === 'string' ? query.accessId : undefined;
    const parameterNames = Object.keys(record(params)), publicParams = Array.isArray(query.publicParams) ? query.publicParams.filter((name): name is string => typeof name === 'string' && parameterNames.includes(name)) : [];
    const [sources, setSources] = useState<AnalysisAccessSource[]>([]), [sourceStatus, setSourceStatus] = useState({ loading: true, error: '' }), [sourceRefresh, setSourceRefresh] = useState(0), [search, setSearch] = useState('');
    const [schema, setSchema] = useState<{ key: string; columns: BIColumn[]; loading: boolean; error: string }>({ key: '', columns: [], loading: false, error: '' }), [schemaRefresh, setSchemaRefresh] = useState(0);
    const [paramsText, setParamsText] = useState<string | null>(null), [paramsError, setParamsError] = useState('');
    const [sourceDecision, setSourceDecision] = useState<'conflict' | 'restore' | 'discard' | null>(null);
    const paramsBase = useRef('');
    useDataDraftPending(paramsText !== null);
    const paramsKey = JSON.stringify(params);
    useEffect(() => { if (paramsText === null) setParamsError(''); }, [paramsKey, paramsText]);
    const schemaKey = JSON.stringify([enabled, accessCode, accessId, params, schemaRefresh]);
    useEffect(() => {
        const controller = new AbortController(); setSourceStatus({ loading: true, error: '' });
        void analysisSources(controller.signal).then(value => { if (!controller.signal.aborted) { setSources(value); setSourceStatus({ loading: false, error: '' }); } }).catch(reason => { if (!controller.signal.aborted) setSourceStatus({ loading: false, error: queryError(reason) }); });
        return () => controller.abort();
    }, [sourceRefresh]);
    useEffect(() => {
        const controller = new AbortController(); setSchema({ key: schemaKey, columns: [], loading: enabled && Boolean(accessCode), error: '' });
        if (enabled && accessCode) void (async () => {
            const request = biQueryRequestSchema.parse({ kind: 'aggregate', aggregate: 'count', accessCode, params });
            return analysisSchema(accessCode, request.params, controller.signal, accessId);
        })().then(columns => { if (!controller.signal.aborted) setSchema({ key: schemaKey, columns, loading: false, error: '' }); }).catch(reason => { if (!controller.signal.aborted) setSchema({ key: schemaKey, columns: [], loading: false, error: queryError(reason) }); });
        return () => controller.abort();
    }, [schemaKey]);
    const currentSchema = schema.key === schemaKey ? schema : { columns: [], loading: enabled && Boolean(accessCode), error: '' };
    const columns = currentSchema.columns, fieldOptions = useMemo(() => columns.map(column => ({ value: column.name, label: column.label + ' · ' + column.type + (column.primary ? ' · 唯一键候选' : ''), disabled: column.type === 'unsupported' })), [columns]);
    const numeric = fieldOptions.filter(field => ['number', 'bigint'].includes(columns.find(column => column.name === field.value)!.type)), times = fieldOptions.filter(field => ['date', 'datetime', 'timestamp'].includes(columns.find(column => column.name === field.value)!.type));
    const selected = sources.find(source => source.accessCode === accessCode), required = selected?.inputParams?.filter(param => !['page', 'pageSize'].includes(param.name)) || [];
    const changeQuery = (values: DataRecord) => edit(draft => { draft.biQuery = { enabled: false, accessCode: '', params: {}, recordFields: [], ...record(draft.biQuery), ...values }; });
    const sourceBackup = remote ? undefined : draftBiSource(option)?.local;
    function changeSource(action: 'enable' | 'restore' | 'keep') {
        if (!editSource) return;
        const nextOption = structuredClone(option), nextRequest = structuredClone(record(request));
        if (action === 'enable') enableBiSource(nextOption, nextRequest);
        else disableBiSource(nextOption, nextRequest, kind === 'TablesBasic' ? 'table' : 'analysis', action);
        editSource(draft => applyBiSource(draft, nextOption), draft => applySourceRequest(draft, nextRequest));
        setSourceDecision(null);
    }
    function applyParams() {
        if (paramsText !== null && paramsBase.current !== paramsKey) { setParamsError('查询参数在编辑期间已改变，请取消修改后重新输入'); return; }
        try {
            const parsed = biQueryRequestSchema.parse({ kind: 'aggregate', aggregate: 'count', accessCode: accessCode || 'pending', params: JSON.parse(paramsText ?? paramsKey) });
            const parameterBindings = Object.fromEntries(Object.entries(record(query.parameterBindings)).filter(([name]) => Object.hasOwn(parsed.params, name)));
            changeQuery({ params: parsed.params, parameterBindings, publicParams: publicParams.filter(name => Object.hasOwn(parsed.params, name)) });
            setParamsText(null); setParamsError('');
        } catch { setParamsError('参数必须是 JSON 对象，值为文本、数值、布尔、null 或它们的数组；未应用无效内容'); }
    }
    function resetSelectValue(draft: DataRecord) { draft.selectValue = draft.multiple ? [] : draft.showAll ? '' : null; draft.filterValueSelected = false; }
    function mapping(label: string, path: string[], options = fieldOptions, disabled = false) {
        let value: unknown = option; for (const part of path) value = record(value)[part]; const current = typeof value === 'string' ? value : '';
        const entries = [{ value: '', label: '未选择' }, ...options]; if (current && !entries.some(entry => entry.value === current)) entries.push({ value: current, label: '当前：' + current });
        return <FieldRow key={label} label={label}><Select label={label} placeholder="未选择" value={JSON.stringify(['field', current])} options={entries.map(entry => ({ ...entry, value: JSON.stringify(['field', entry.value]) }))} disabled={disabled} onValueChange={value => edit(draft => {
            const selected = JSON.parse(value)[1] as string;
            if (remote) {
                const fields = { ...record(draft.filterFields) }; if (selected) fields[path[1]] = selected; else delete fields[path[1]]; draft.filterFields = fields;
                if (path[1] === (draft.filterField || 'entity')) resetSelectValue(draft);
            } else writePath(draft, path, selected);
        })} /></FieldRow>;
    }
    const sourceOptions = sources.filter(source => !search.trim() || (source.accessName + source.accessCode).toLowerCase().includes(search.trim().toLowerCase())).map(source => { const availability = querySourceAvailability(source); return { value: source.accessCode, label: source.accessName + ' (' + source.accessCode + ') · ' + availability.label, disabled: availability.disabled }; });
    if (accessCode && !sourceOptions.some(source => source.value === accessCode)) sourceOptions.push({ value: accessCode, label: selected ? selected.accessName + ' (' + accessCode + ')' : '当前：' + accessCode, disabled: selected ? querySourceAvailability(selected).disabled : false });
    return <ChartSection title={remote ? '远程候选来源' : '服务端 BI 查询'}><FieldRow label={remote ? '启用授权候选查询' : kind === 'TablesBasic' ? '完整来源明细' : '完整来源统计'}><Switch aria-label={remote ? '独立远程候选查询' : '启用服务端 BI 查询'} checked={enabled} disabled={disabledSourceChanges || paramsText !== null || !remote && !editSource} onCheckedChange={value => {
        if (!remote) {
            if (value && sourceBackup) { setSourceDecision('restore'); return; }
            if (!value && sourceBackup && !draftSourceMatches(option, record(request))) { setSourceDecision('conflict'); return; }
            changeSource(value ? 'enable' : 'restore'); return;
        }
        const update = (draft: DataRecord) => {
            draft.biQuery = { ...{ enabled: false, accessCode: '', params: {}, recordFields: [] }, ...record(draft.biQuery), enabled: value };
            if (value) { draft.fields ||= { entity: '', time: '' }; draft.filterFields ||= {}; draft.filterField ||= 'entity'; draft.timeZone ||= 'Asia/Shanghai'; draft.dataMode = 'bound'; }
            resetSelectValue(draft);
        };
        edit(update);
    }} /></FieldRow>
        {!remote && <p className="muted">切换前的数据与字段映射只保存在项目草稿。发布、分享、模板、组件组合和运行包不包含备份；恢复发布版本后无法取回。远程来源恢复后需手动启用，并使用当前公共接口配置。</p>}
        {!remote && sourceBackup && !enabled && <div className="chart-data-actions"><Button size="sm" disabled={disabledSourceChanges || paramsText !== null} onClick={() => setSourceDecision('restore')}>恢复切换前的数据和来源</Button><Button size="sm" variant="secondary" disabled={disabledSourceChanges || paramsText !== null} onClick={() => setSourceDecision('discard')}>放弃来源备份</Button></div>}
        {!remote && sourceDecision && <div role="alert"><p>{sourceDecision === 'conflict' ? '当前数据来源已更改。恢复备份会覆盖当前来源；也可保留当前来源并暂停请求。' : sourceDecision === 'restore' ? '恢复备份会覆盖当前数据和来源。远程来源恢复后保持暂停。' : '放弃后无法恢复切换前的数据和来源。'}</p><div className="chart-data-actions">
            {sourceDecision !== 'discard' && <Button size="sm" disabled={disabledSourceChanges || paramsText !== null} onClick={() => changeSource('restore')}>确认恢复</Button>}
            {sourceDecision === 'conflict' && <Button size="sm" variant="secondary" disabled={disabledSourceChanges || paramsText !== null} onClick={() => changeSource('keep')}>保留当前来源并暂停</Button>}
            {sourceDecision === 'discard' && <Button size="sm" variant="danger" disabled={disabledSourceChanges || paramsText !== null} onClick={() => { edit(discardDraftSource); setSourceDecision(null); }}>确认放弃</Button>}
            <Button size="sm" variant="secondary" onClick={() => setSourceDecision(null)}>取消</Button></div></div>}
        {!enabled && paramsText !== null && <><p className="muted">查询已关闭，尚未应用的参数可复制或取消。</p><Textarea aria-label="未应用查询参数 JSON" className="chart-json-editor" value={paramsText} readOnly /><Button variant="secondary" onClick={() => { setParamsText(null); setParamsError(''); }}>取消参数修改</Button></>}
        {enabled && <><FieldRow label="搜索接入"><Input aria-label="搜索分析数据接入" data-staged-draft-ignore value={search} onChange={event => setSearch(event.target.value)} placeholder="名称或接入编码" /></FieldRow>
            <FieldRow label="数据接入"><Select label={remote ? '候选数据接入' : '分析数据接入'} placeholder={sourceStatus.loading ? '加载接入…' : '选择表或只读 SQL 接入'} value={JSON.stringify(['source', accessCode])} disabled={disabledSourceChanges || paramsText !== null} options={[{ value: '', label: '未选择' }, ...sourceOptions].map(entry => ({ ...entry, value: JSON.stringify(['source', entry.value]) }))} onValueChange={value => {
                edit(draft => {
                    const { accessId: _fixed, ...previous } = record(draft.biQuery);
                    draft.biQuery = { ...{ enabled: false, accessCode: '', params: {}, recordFields: [] }, ...previous, accessCode: JSON.parse(value)[1], params: {}, recordFields: [], publicParams: [], parameterBindings: {} };
                    if (remote) { draft.filterFields = {}; resetSelectValue(draft); return; }
                    const fields = record(draft.fields);
                    if (kind === 'TablesBasic') { draft.recordColumns = []; fields.start = ''; fields.end = ''; }
                    else { draft.dimensions = []; fields.value = ''; fields.column = ''; if (['BoxPlot', 'Pareto'].includes(kind)) fields.category = ''; }
                    fields.entity = ''; fields.time = ''; draft.fields = fields; draft.rowKey = ''; draft.filterFields = {}; draft.labels = {}; draft.dataset = null; draft.updatedAt = '';
                }); setParamsText(null); setParamsError('');
            }} /></FieldRow>
            {sourceStatus.error && <p role="alert" className="form-error">{sourceStatus.error}</p>}<Button variant="ghost" disabled={sourceStatus.loading} onClick={() => setSourceRefresh(value => value + 1)}>刷新接入列表</Button>
            <p className="muted">{remote ? '从授权表、已保存只读 SQL 或文件表读取候选；搜索与分页在服务端执行，不用当前缓存推断完整选项。' : '支持数据库表、已保存只读 SQL 和已发布文件表；明细分页查询。'}</p>
            {selected?.mode === 'sql' && <p className="muted">统计范围是已保存 SQL 的完整结果，保留 SQL 自身筛选和条数限制。已聚合指标需确认能否再次聚合；分页 SQL 应另存不分页的读取接入。</p>}
            {kind === 'Histogram' && <p className="muted">按完整范围等宽分箱，NULL 不计入有效样本。点击箱体可筛选来源明细和同组分析。</p>}
            {kind === 'BoxPlot' && <p className="muted">完整来源按 Type 7 计算分位数，以 1.5 IQR 标记离群。NULL 不计入有效样本；同值离群点合并，明细保留原记录。分组留空时统计全部样本。</p>}
            {kind === 'CalendarHeatmap' && <p className="muted">按完整来源逐日统计，留空年份时显示最早有日期的年份。纯日期和墙上时间保持来源日期，带时区时间按显示时区转换。日期缺失单独计数，观测不完整不补 0；点击日期联动原始明细。数据库需支持所选时区，转换失败时拒绝部分统计。</p>}
            {kind === 'Pareto' && <p className="muted">按完整结果计算类别贡献与累计占比，最多 4096 类；缺测或负值不作为零或从分母中略去。类别选择和累计阈值选择使用原生类别条件查询明细，累计折线的单点仍只选择一个类别。</p>}
            {required.map(param => <p key={param.name} className="muted">{param.name}{param.required ? '（必填）' : ''} · {param.description || param.type || '按接入参数类型填写'}{param.defaultValue !== undefined ? ' · 默认 ' + JSON.stringify(param.defaultValue) : ''}</p>)}
            <Textarea aria-label="分析查询参数 JSON" className="chart-json-editor" value={paramsText ?? JSON.stringify(params, null, 2)} onChange={event => { if (paramsText === null) paramsBase.current = paramsKey; setParamsText(event.target.value); setParamsError(''); }} />
            <div className="chart-data-actions"><Button onClick={applyParams}>应用查询参数</Button><Button variant="secondary" disabled={paramsText === null} onClick={() => { setParamsText(null); setParamsError(''); }}>取消参数修改</Button><Button disabled={currentSchema.loading} onClick={() => setSchemaRefresh(value => value + 1)}>刷新字段</Button></div>
            {parameterNames.length > 0 && <><p className="muted">可在“变量绑定”中为分析查询参数选择页面变量或页面参数。</p><FieldChecklist label="公开分享可变参数" value={publicParams} options={parameterNames.map(name => ({ value: name, label: name, disabled: disabledSourceChanges || paramsText !== null }))} onChange={values => changeQuery({ publicParams: values })} /><p className="muted">公开分享的访问者可以更改勾选参数的值；租户、权限等固定约束请勿勾选。</p></>}
            {(paramsError || currentSchema.error) && <p role="alert" className="form-error">{paramsError || currentSchema.error}</p>}
            {currentSchema.loading && <p role="status">读取来源字段…</p>}
            {remote && <FieldRow label="查询时区"><CommitInput label="远程候选查询时区" value={option.timeZone} onCommit={value => edit(draft => { draft.timeZone = value; })} /></FieldRow>}
            {columns.length > 0 && (remote ? <>
                {mapping('远程候选值字段', ['filterFields', String(option.filterField || 'entity')])}
                {mapping('远程候选名称字段', ['filterFields', 'label'])}
                {([['entity', '同组实体字段'], ['category', '同组类别字段'], ['status', '同组状态字段'], ['time', '同组时间字段'], ['record', '同组记录字段'], ['area', '同组区域字段']] as const).filter(([field]) => field !== (option.filterField || 'entity')).map(([field, label]) => mapping(label, ['filterFields', field], field === 'time' ? times : fieldOptions))}
                <p className="muted">候选值以原始类型保存，NULL、空文本、0 与“全部”分开。其它同组条件取交集，缺少映射时说明原因；不把当前选择反过来缩小自己的候选。</p>
            </> : <><div className="chart-config-fields">
                {kind !== 'TablesBasic' && mapping('分析度量字段', ['fields', 'value'], numeric, !['Histogram', 'BoxPlot'].includes(kind) && option.aggregate === 'count')}
                {kind === 'BoxPlot' && mapping('箱线分组字段', ['fields', 'category'])}
                {kind === 'Pareto' && mapping('帕累托类别字段', ['fields', 'category'])}
                {kind === 'PivotTable' && mapping('分析列维度', ['fields', 'column'])}
                {mapping('分析唯一记录键', ['rowKey'])}{mapping('分析实体字段', ['fields', 'entity'])}{mapping('分析时间字段', ['fields', 'time'], times)}
            </div>
                {!['Histogram', 'BoxPlot', 'CalendarHeatmap', 'Pareto', 'TablesBasic'].includes(kind) && <StringListField label="分析逐级维度" values={Array.isArray(option.dimensions) ? option.dimensions as string[] : []} suggestions={fieldOptions.filter(option => !option.disabled).map(option => option.value)} allowedOnly onChange={dimensions => edit(draft => { draft.dimensions = dimensions; })} />}
                <FieldChecklist label="分析明细字段" value={kind === 'TablesBasic' ? (Array.isArray(option.recordColumns) ? option.recordColumns : []).filter(column => record(column).visible !== false && record(column).field).map(column => String(record(column).field)) : Array.isArray(query.recordFields) ? query.recordFields as string[] : []} options={fieldOptions} onChange={recordFields => kind === 'TablesBasic' ? edit(draft => {
                    const existing = Array.isArray(draft.recordColumns) ? draft.recordColumns : [];
                    draft.recordColumns = [...recordFields.map(field => ({ field, title: columns.find(column => column.name === field)?.label || field, unit: '', ...record(existing.find(column => record(column).field === field)), visible: true })), ...existing.filter(column => !recordFields.includes(String(record(column).field))).map(column => ({ ...record(column), visible: false }))];
                }) : changeQuery({ recordFields })} />
            </>)}
            <p className="muted">均值和总计沿用原始统计因子，缺测保持未知。来源、单位、时区与筛选字段应使用同一业务口径。</p>
        </>}
    </ChartSection>;
}
