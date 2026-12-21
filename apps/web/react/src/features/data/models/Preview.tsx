import { useEffect, useId, useRef, useState } from 'react';
import { Download, Play } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, FieldRow, Input, Spinner } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import type { DataQueryResponse } from '@w3d/screen-core/data';
import { readToken } from '../../../api/client';
import { previewModel, previewSavedModel, queryModel, type SavedModel } from '../../../api/models';
import { modelDraft, parameterValues, type ModelDraft } from './draft';
import { ParameterValue } from './Parameters';

function display(value: unknown) { return value === null || value === undefined ? '—' : typeof value === 'object' ? JSON.stringify(value) : String(value); }
function downloadCsv(result: DataQueryResponse) {
    const { dimensions, source } = result.dataset, cell = (value: unknown) => '"' + (value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value)).replace(/"/g, '""') + '"';
    const csv = '\uFEFF' + [dimensions.map(cell).join(','), ...source.map(row => dimensions.map(name => cell(row[name])).join(','))].join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })), anchor = document.createElement('a');
    anchor.href = url; anchor.download = (result.modelName || '模型预览') + '.csv'; anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
export function PreviewPanel({ model, saved = false, allowCondition = false, sessionToken }: { model: ModelDraft; saved?: boolean; allowCondition?: boolean; sessionToken?: string }) {
    const [parameters, setParameters] = useState<DataRecord>(() => parameterValues(model.sqlParameters));
    const [limit, setLimit] = useState('100'), [filter, setFilter] = useState('');
    const [state, setState] = useState<{ key: string; data: DataQueryResponse | null; busy: boolean; error: string }>({ key: '', data: null, busy: false, error: '' });
    const [initialActor] = useState(readToken);
    const actor = sessionToken ?? initialActor, hasCondition = saved && allowCondition && model.editable === true;
    const condition = hasCondition ? filter.trim() : '';
    const modelId = model.id, runnable = saved ? Boolean(modelId) && model.status !== 0 : Boolean(model.datasourceId);
    const limitId = useId(), filterId = useId();
    const controller = useRef<AbortController | null>(null), key = JSON.stringify([model, parameters, limit, saved, hasCondition, condition, actor]);
    const latestKey = useRef(key);
    latestKey.current = key;
    useEffect(() => { setParameters(parameterValues(model.sqlParameters)); }, [model.sqlParameters]);
    useEffect(() => () => { controller.current?.abort(); }, [key]);
    const run = async () => {
        if (!runnable || readToken() !== actor) return;
        controller.current?.abort();
        const pageSize = Number(limit);
        if (!Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 1000) {
            setState({ key, data: null, busy: false, error: '预览行数需为 1 至 1000 的整数。' });
            return;
        }
        const owned = new AbortController();
        controller.current = owned;
        const isCurrent = () => controller.current === owned && !owned.signal.aborted && latestKey.current === key && readToken() === actor;
        setState({ key, data: null, busy: true, error: '' });
        try {
            let data: DataQueryResponse;
            if (!saved) data = await previewModel(model, parameters, pageSize, owned.signal);
            else if (condition) data = await previewSavedModel(modelId!, parameters, pageSize, condition, owned.signal);
            else data = await queryModel(modelId!, { parameters, pagination: { page: 1, pageSize, countTotal: true }, useCache: false }, owned.signal);
            if (isCurrent()) setState({ key, data, busy: false, error: '' });
        } catch (reason) {
            if (isCurrent()) setState({ key, data: null, busy: false, error: reason instanceof Error ? reason.message : '预览失败' });
        } finally {
            if (controller.current === owned) controller.current = null;
        }
    };
    const current = state.key === key, result = current ? state.data : null, busy = current && state.busy;
    return <section className="model-preview-section"><div className="section-heading"><div><h2>数据预览</h2><p className="muted">{saved ? '查询已保存模型，跳过缓存。' : '使用当前草稿运行只读查询，不保存模型。'}</p></div>
        <div className="model-inline-actions"><Button variant="primary" disabled={busy || !runnable} onClick={() => { void run(); }}>{busy ? <Spinner /> : <Play size={14} />}运行预览</Button>
            <Button disabled={!result} onClick={() => { if (result) downloadCsv(result); }}><Download size={14} />导出结果</Button></div></div>
        <div className="model-preview-parameters">
            <FieldRow label="预览行数" htmlFor={limitId}><Input id={limitId} type="number" min={1} max={1000} step={1} value={limit} onChange={event => setLimit(event.target.value)} /></FieldRow>
            {hasCondition && <FieldRow label="SQL 筛选条件" htmlFor={filterId} hint="填写 WHERE 后的条件。">
                <Input id={filterId} value={filter} onChange={event => setFilter(event.target.value)} />
            </FieldRow>}
        </div>
        {model.sqlParameters.length > 0 && <div className="model-preview-parameters">{model.sqlParameters.map((parameter, index) => <FieldRow key={index} label={parameter.name + (parameter.required ? ' *' : '')} hint={parameter.description}>
            <ParameterValue label={'预览参数 ' + parameter.name} value={parameters[parameter.name]} type={parameter.type} change={value => setParameters(before => ({ ...before, [parameter.name]: value }))} />
        </FieldRow>)}</div>}
        {current && state.error && <p className="form-error" role="alert">{state.error}</p>}
        {busy ? <div className="list-loading"><Spinner label="查询预览数据" /></div> : result ? <>
            <p className="muted" role="status">返回 {result.dataset.source.length} 条{result.pagination?.total !== null && result.pagination?.total !== undefined ? ' / 共 ' + result.pagination.total + ' 条' : '（未计总数）'} · {result.executeTime ?? 0} ms · {result.updatedAt ? new Date(result.updatedAt).toLocaleString('zh-CN', { hour12: false }) : '时间未知'}</p>
            {!result.dataset.source.length ? <EmptyState title="查询没有返回记录" description="检查筛选或参数，不会以示例数据替代结果。" /> :
                <div className="model-preview-table"><table className="project-table"><thead><tr>{result.dataset.dimensions.map(name => <th key={name}>{name}</th>)}</tr></thead><tbody>{result.dataset.source.map((row, index) => <tr key={index}>{result.dataset.dimensions.map(name => <td key={name} title={display(row[name])}>{display(row[name])}</td>)}</tr>)}</tbody></table></div>}
        </> : (!current || !state.error) && <EmptyState title={state.key && !current ? '配置已改变' : '准备预览'} description={state.key && !current ? '请重新运行，查看当前配置的结果。' : '设置参数后运行，查看真实字段与记录。'} />}
    </section>;
}
export function PreviewDialog({ model, close, allowCondition = false }: { model: SavedModel; close: () => void; allowCondition?: boolean }) {
    const [draft] = useState(() => modelDraft(model));
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={model.modelName + ' · 数据预览'} description="只读查询不会修改模型或来源数据。" className="model-preview-dialog"><PreviewPanel model={draft} saved allowCondition={allowCondition} /></DialogContent></Dialog>;
}
