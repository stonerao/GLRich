import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { datasetRows, record, type DataRecord } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, DialogTrigger, EmptyState, FieldRow, Select, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { executeAccess, type AccessDefinition, type AccessParameter, type AccessResult } from '../../../api/data-access';
import { ApiError, readToken } from '../../../api/client';
import { ResultBlueprint } from './blueprint/Canvas';
import { hasResultBlueprint, useBranches, type BlueprintSettings } from './blueprint/branches';
import { ParameterControl } from './parameters/Control';
import { browserParameterEnvironment, resolveAccessParameters } from './parameters/resolve';

const resultTypes = [{ value: 'list', label: '列表' }, { value: 'object', label: '单个对象' }];
const previewPageSize = 50;

export function ResultTypeField({ value, change, disabled }: { value: AccessDefinition['resultType']; change: (value: AccessDefinition['resultType']) => void; disabled?: boolean }) {
    return <FieldRow label="结果类型"><Select label="接入结果类型" value={value} options={resultTypes} disabled={disabled} onValueChange={next => change(next === 'object' ? 'object' : 'list')} /></FieldRow>;
}

function displayCell(value: unknown) {
    if (value === null || value === undefined) return '—';
    return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function Payload({ value }: { value: unknown }) {
    return <pre className="access-result-json" tabIndex={0}>{JSON.stringify(value, null, 2)}</pre>;
}

function ExecutionInfo({ debug }: { debug: DataRecord }) {
    const fields: [string, unknown][] = [
        ['接入编码', debug.accessCode], ['来源类型', debug.sourceType], ['数据库', debug.dbCode],
        ['执行模式', debug.mode], ['输出模板', debug.outputTemplate], ['执行时间', debug.executedAt],
        ['返回行数', debug.rowCount], ['总记录数', debug.total],
        ['耗时', typeof debug.executionTimeMs === 'number' ? `${debug.executionTimeMs} ms` : undefined]
    ];
    const http = debug.requestMethod ? {
        method: debug.requestMethod, origin: debug.requestUrl, status: debug.responseStatus,
        headers: debug.requestHeaders, body: debug.requestBody
    } : undefined;

    return <div className="access-execution-info">
        <dl>{fields.filter(([, value]) => value !== undefined && value !== '').map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{displayCell(value)}</dd></div>)}</dl>
        {debug.requestedParams !== undefined && <details><summary>请求参数</summary><Payload value={debug.requestedParams} /></details>}
        {debug.resolvedParams !== undefined && <details><summary>实际参数</summary><Payload value={debug.resolvedParams} /></details>}
        {http && <details><summary>HTTP 请求</summary><Payload value={http} /></details>}
        {typeof debug.executedSql === 'string' && debug.executedSql && <details><summary>查询 SQL</summary><pre className="access-result-json" tabIndex={0}>{debug.executedSql}</pre></details>}
        {typeof debug.countSql === 'string' && debug.countSql && <details><summary>计数 SQL</summary><pre className="access-result-json" tabIndex={0}>{debug.countSql}</pre></details>}
    </div>;
}

function ResultDetails({ result, debug }: { result?: AccessResult; debug?: DataRecord }) {
    const raw = result && (result.previewResponse === undefined ? result.rawData : result.previewResponse);
    return <Tabs defaultValue={result ? 'transformed' : 'execution'}>
        <TabsList aria-label="执行结果详情">
            {result && <TabsTrigger value="transformed">转换结果</TabsTrigger>}
            {raw !== undefined && <TabsTrigger value="raw">原始响应</TabsTrigger>}
            {debug && <TabsTrigger value="execution">执行信息</TabsTrigger>}
        </TabsList>
        {result && <TabsContent value="transformed"><Payload value={result.data} /></TabsContent>}
        {raw !== undefined && <TabsContent value="raw"><Payload value={raw} /></TabsContent>}
        {debug && <TabsContent value="execution"><ExecutionInfo debug={debug} /></TabsContent>}
    </Tabs>;
}

export function ResultView({ result, details = false, blueprint = {}, blueprintContent }: {
    result?: AccessResult; details?: boolean; blueprint?: BlueprintSettings; blueprintContent?: ReactNode;
}) {
    const branches = useBranches(blueprint);
    const [page, setPage] = useState(1);
    const [format, setFormat] = useState<'table' | 'json' | 'blueprint'>(!result || hasResultBlueprint(blueprint.saved) ? 'blueprint' : 'table');
    const [detailsOpen, setDetailsOpen] = useState(false);
    const detailsId = useId();
    const detailsPanel = useRef<HTMLElement>(null);
    useEffect(() => setPage(1), [result]);
    useEffect(() => {
        if (detailsOpen) detailsPanel.current?.scrollIntoView({ block: 'nearest' });
    }, [detailsOpen]);
    const data = result?.data;
    const object = record(data);
    const source = Array.isArray(data) ? data : object.source;
    const table = Array.isArray(source)
        ? source.every(row => row && typeof row === 'object') ? datasetRows(data, true) : null
        : Object.keys(object).length ? datasetRows([object], true) : null;
    const rows = table?.rows, columns = table ? [...new Set([...table.dimensions, ...table.rows.flatMap(row => Object.keys(row))])] : [];
    const pageCount = Math.ceil((rows?.length ?? 0) / previewPageSize);
    const view = !result ? 'blueprint' : format === 'table' && !rows ? 'json' : format;
    return <div className="access-results">
        <div className="section-heading access-result-toolbar"><p className="muted" role="status">{!result ? '数据蓝图 · 运行后查看字段值' : rows ? '返回 ' + rows.length + ' 行' : '请求已完成'}{result?.total !== undefined ? ' / 共 ' + result.total + ' 条' : ''}{typeof result?.debug?.executionTimeMs === 'number' ? ' · ' + result.debug.executionTimeMs + ' ms' : ''}</p>
            {result && <div className="access-actions access-result-actions">
                {details && <Button size="sm" aria-expanded={detailsOpen} aria-controls={detailsId}
                    onClick={() => setDetailsOpen(open => !open)}>执行详情</Button>}
                <div className="access-actions" role="group" aria-label="结果显示格式">
                    {rows && <Button size="sm" variant="ghost" aria-pressed={view === 'table'} onClick={() => setFormat('table')}>表格</Button>}
                    <Button size="sm" variant="ghost" aria-pressed={view === 'json'} onClick={() => setFormat('json')}>JSON</Button>
                    <Button size="sm" variant="ghost" aria-pressed={view === 'blueprint'} onClick={() => setFormat('blueprint')}>数据蓝图</Button>
                </div>
            </div>}
        </div>
        {view === 'blueprint' ? blueprintContent ?? <ResultBlueprint {...branches} value={data} loaded={Boolean(result)} disabled={blueprint.disabled} />
        : view === 'json' || !rows ? <Payload value={data} />
        : !rows.length ? <EmptyState title="没有返回记录" /> : <>
            <div className="access-table-scroll"><table className="project-table"><thead><tr>{columns.map(column => <th key={column}>{column}</th>)}</tr></thead>
                <tbody>{rows.slice((page - 1) * previewPageSize, page * previewPageSize).map((row, index) => <tr key={index}>{columns.map(column => {
                    const cell = displayCell(row[column]);
                    return <td key={column} title={cell}>{cell}</td>;
                })}</tr>)}</tbody>
            </table></div>
            {pageCount > 1 && <footer className="project-pagination"><span>第 {page} / {pageCount} 页</span><div><Button size="sm" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>上一页结果</Button><Button size="sm" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>下一页结果</Button></div></footer>}
        </>}
        {details && result && <section ref={detailsPanel} className="access-result-details" id={detailsId} aria-labelledby={detailsId + '-title'} hidden={!detailsOpen}>
            <h3 id={detailsId + '-title'}>执行结果详情</h3>
            {detailsOpen && <ResultDetails result={result} debug={result.debug} />}
        </section>}
    </div>;
}

type PreviewState = { key: string } & (
    { status: 'running' | 'stale' } | { status: 'ready'; result: AccessResult } | { status: 'failed'; message: string; debug?: DataRecord }
);

export function RunParameterFields({ definitions, params, overrides, change, reset, disabled }: {
    definitions: AccessParameter[]; params: DataRecord; overrides: DataRecord; disabled?: boolean;
    change: (name: string, value: unknown) => void; reset: (name: string) => void;
}) {
    return <div className="access-preview-parameters">{definitions.map((parameter, index) => <FieldRow key={index}
        label={parameter.name + (parameter.required ? ' *' : '')} hint={parameter.description}>
        <ParameterControl parameter={parameter} value={params[parameter.name]} parameters={params} liveOptions disabled={disabled}
            change={value => change(parameter.name, value)} />
        {parameter.valueSource && parameter.valueSource !== 'manual' && <div className="access-actions">
            <span className="muted">{Object.hasOwn(overrides, parameter.name) ? '临时手动值' : parameter.valueSource === 'component'
                ? '此处使用默认值，组件取值在页面运行时生效' : '来源：' + parameter.valueSource}</span>
            {Object.hasOwn(overrides, parameter.name) && <Button size="sm" disabled={disabled} onClick={() => reset(parameter.name)}>恢复自动取值</Button>}
        </div>}
    </FieldRow>)}</div>;
}

export function AccessPreview({ model, saved = false, onSample }: { model: AccessDefinition; saved?: boolean; onSample?: (result: AccessResult | null) => void }) {
    const [overrides, setOverrides] = useState<DataRecord>({});
    const [automatic, setAutomatic] = useState<DataRecord>(() => resolveAccessParameters(model.inputParams || [], {}, browserParameterEnvironment()));
    const [state, setState] = useState<PreviewState | null>(null);
    const params = { ...automatic, ...overrides };
    const actor = readToken(), key = JSON.stringify([model, overrides, saved, actor]);
    const currentKey = useRef(key), request = useRef<{ key: string; controller: AbortController } | null>(null);
    currentKey.current = key;
    useEffect(() => {
        setState(previous => previous && previous.key !== key ? { key, status: 'stale' } : previous);
        return () => { if (request.current?.key === key) request.current.controller.abort(); };
    }, [key]);

    const run = async () => {
        request.current?.controller.abort();
        const owned = { key, controller: new AbortController() };
        request.current = owned;
        const isCurrent = () => request.current === owned && !owned.controller.signal.aborted && currentKey.current === key;
        onSample?.(null);
        setState({ key, status: 'running' });
        try {
            const latest = resolveAccessParameters(model.inputParams || [], {}, browserParameterEnvironment());
            setAutomatic(latest);
            const result = await executeAccess(model.accessCode, { ...latest, ...overrides }, saved ? undefined : model, owned.controller.signal);
            if (!isCurrent()) return;
            if (readToken() !== actor) throw new Error('登录身份已变化，请重新运行预览');
            setState({ key, status: 'ready', result });
            onSample?.(result);
        } catch (reason) {
            if (!isCurrent()) return;
            const sameActor = readToken() === actor;
            const message = reason instanceof Error ? reason.message : '执行失败';
            const debug = sameActor && !saved && reason instanceof ApiError ? record(reason.body.debug) : {};
            setState({ key, status: 'failed', message: sameActor ? message : '登录身份已变化，请重新运行预览', debug: Object.keys(debug).length ? debug : undefined });
        } finally {
            if (request.current === owned) request.current = null;
        }
    };
    const current = state?.key === key ? state : null;
    const hasBlueprint = hasResultBlueprint(model.blueprintData);
    return <section className="access-section"><div className="section-heading"><div><h2>真实数据预览</h2><p className="muted">{!model.id ? '请先保存接入，再运行预览。' : saved ? '运行已保存的接入配置。' : '使用当前草稿临时执行。'} 空值沿用接入声明的默认参数。</p></div><Button variant="primary" disabled={!model.id || current?.status === 'running'} onClick={() => { void run(); }}>{current?.status === 'running' && <Spinner />}运行预览</Button></div>
        {Boolean(model.inputParams?.length) && <RunParameterFields definitions={model.inputParams || []} params={params} overrides={overrides}
            change={(name, value) => { onSample?.(null); setOverrides(before => ({ ...before, [name]: value })); }}
            reset={name => { onSample?.(null); setOverrides(before => Object.fromEntries(Object.entries(before).filter(([key]) => key !== name))); }} />}
        {current?.status === 'failed' && <div className="section-heading"><p className="form-error" role="alert">{current.message}</p>{current.debug && <Dialog>
            <DialogTrigger asChild><Button size="sm">执行详情</Button></DialogTrigger>
            <DialogContent title="执行结果详情" className="access-wide-dialog"><ResultDetails debug={current.debug} /></DialogContent>
        </Dialog>}</div>}
        {(current?.status === 'ready' || (!current && hasBlueprint)) &&
            <ResultView result={current?.status === 'ready' ? current.result : undefined} details={!saved} blueprint={{ saved: model.blueprintData }} />}
        {current?.status === 'running' && <div className="list-loading"><Spinner /></div>}
        {((!current && !hasBlueprint) || current?.status === 'stale') && <EmptyState title={state ? '配置已变化，请重新运行' : '运行后查看真实数据'} />}
    </section>;
}
export function PreviewDialog({ model, close }: { model: AccessDefinition; close: () => void }) {
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={model.accessName + ' · 接入预览'} className="access-wide-dialog"><AccessPreview model={model} saved /></DialogContent></Dialog>;
}
