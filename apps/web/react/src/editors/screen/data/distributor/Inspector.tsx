import { useOptionSettingsAI } from '../../ai-settings/useOptionSettingsAI';
import { pathField } from '../../ai-settings/model';
import { useRef, useState } from 'react';
import { isCanonicalModelDataset, record, type DataRecord } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, NumericField, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { CodeEditor } from '../../../../shared/code-editor';
import { TableDataEditor } from '../../charts/DataEditor';
import { RequestFields } from '../Fields';
import { changesRequestFieldLayout, focusInvalidParameter } from '../parameters/Table';
import { requestVariableOptions } from '../RequestVariables';
import { TransformFields } from '../TransformFields';
import { parseJsonDraft, useJsonDraft } from '../jsonDraft';
import { resolvePondRequest, sourceMode } from '../request';
import type { ScreenInspectorProps } from '../../types';
import { bindingsOf, columnLetter, dataTable, modelColumnAliases } from './model';
import { DistributorBindings } from './Bindings';
import { DistributorTable } from './Table';
import { useDistributorPreview } from './Preview';
import { usePageControlContext } from '../provider';
import { commitDistributor } from './commit';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import '../styles.css';
import './style.css';

function DistributorDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [global] = useState(() => session.getSnapshot().document.requestGlobalConfig);
    const requestGlobal = usePageControlContext()?.document.requestGlobalConfig ?? global;
    const [option, setOption] = useState(() => structuredClone(component.option)), [request, setRequest] = useState(() => structuredClone(record(component.request))), [filter, setFilter] = useState(typeof component.filter === 'string' ? component.filter : '');
    const [previousPreviewFilter, setPreviousPreviewFilter] = useState<string | null>(null);
    const [tab, setTab] = useState('bindings'), [active, setActive] = useState(''), [error, setError] = useState('');
    const fields = useRef<HTMLDivElement>(null), variables = requestVariableOptions(session.getSnapshot().document.editCanvasConfig);
    const requestDraft = useJsonDraft(request), datasetDraft = useJsonDraft(option.dataset), hasDraft = requestDraft.draft !== null || datasetDraft.draft !== null;
    const markDraftInput = useStagedDraftRegistration(hasDraft || JSON.stringify(option) !== JSON.stringify(base.option) || JSON.stringify(request) !== JSON.stringify(record(base.request)) || filter !== String(base.filter || ''), close);
    const staged = { ...base, option, request, filter: filter === String(base.filter || '') ? base.filter : filter };
    const preview = useDistributorPreview(previousPreviewFilter === null ? staged : { ...staged, filter: previousPreviewFilter }, base), table = dataTable(preview.dataset), canonical = isCanonicalModelDataset(preview.dataset);
    let leaf = request;
    try { leaf = resolvePondRequest(request, requestGlobal); } catch { /* 配置错误由预览显示。 */ }
    const aliases = modelColumnAliases(leaf, preview.source?.response);
    const change = (patch: DataRecord) => { setOption(before => ({ ...before, ...patch })); setError(''); };
    const validParameters = () => {
        if (!focusInvalidParameter(fields.current)) return true;
        setError('请补全请求参数的名称和值'); return false;
    };
    const changeRequest = (patch: DataRecord) => {
        if (changesRequestFieldLayout(request, patch) && !validParameters()) return;
        if (patch.requestDataType === 0 && sourceMode(request) !== 0 && Object.hasOwn(request, 'staticDataset')) {
            if (datasetDraft.draft !== null) { setError('请先应用或放弃静态数据 JSON'); return; }
            setOption(before => ({ ...before, dataset: structuredClone(request.staticDataset) }));
        }
        setRequest(before => ({ ...before, ...patch })); setError('');
    };
    const json = (name: 'request' | 'dataset', label: string) => {
        const draft = name === 'request' ? requestDraft : datasetDraft, raw = draft.draft;
        return <section className="screen-request-section"><h3>{label}</h3><Textarea aria-label={label + ' JSON'} rows={12} value={draft.text} onChange={event => draft.change(event.target.value)} />
            {draft.stale && <p role="status" className="muted">{label}已变化；请放弃当前 JSON 编辑后重新输入。</p>}
            {raw !== null && <div className="distributor-actions"><Button onClick={() => { draft.discard(); setError(''); }}>放弃 {label} JSON</Button><Button onClick={() => { try {
        const value = parseJsonDraft(raw, name === 'request' ? request : option.dataset); if (name === 'request' && (!value || typeof value !== 'object' || Array.isArray(value))) throw Error('请求配置必须是 JSON 对象');
        if (name === 'request') {
            const next = value as DataRecord;
            if (sourceMode(next) === 0 && sourceMode(request) !== 0 && Object.hasOwn(next, 'staticDataset')) {
                if (datasetDraft.draft !== null) throw Error('请先应用或放弃静态数据 JSON');
                setOption(before => ({ ...before, dataset: structuredClone(next.staticDataset) }));
            }
            setRequest(next);
        } else change({ dataset: value });
        draft.discard(); setError('');
    } catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 无效'); } }}>应用 {label} JSON</Button></div>}</section>;
    };
    const maxRows = option.maxRows === null ? null : Number(option.maxRows ?? 20);
    const ai = useOptionSettingsAI({ component: { ...component, request }, session, disabled: disabled || preview.identityChanged, area: '数据源与组件绑定', option, update: setOption, staticData: true, extraFields: value => [pathField(value, ['maxRows'], '最大预览行数', 'number', { min: 1, max: 500, fallback: 20 })], blockedReason: hasDraft ? '请先应用或取消 JSON 编辑。' : undefined });
    return <DialogContent className="distributor-settings-dialog" title="数据源与组件绑定" headerActions={ai.action} onInputCapture={markDraftInput} description="预览数据并将单元格绑定到文字、图片或数字组件，确认后可整体撤销。">{ai.panel}<fieldset disabled={disabled || preview.identityChanged}>
        <div className="distributor-settings-columns"><section className="distributor-preview"><div className="distributor-actions"><strong>数据预览</strong><Button disabled={preview.loading} onClick={() => { if (hasDraft) { setError('请先应用或放弃 JSON 编辑'); return; } if (!validParameters()) return; void preview.refresh(); }}>{preview.loading ? '正在读取…' : '读取数据预览'}</Button></div><FieldRow label="最大预览行数"><NumericField aria-label="最大预览行数" value={maxRows} min={1} max={500} nullable onValueCommit={maxRows => change({ maxRows })} /></FieldRow><p className="muted">共 {table.rows.length} 行 · {table.columns.length} 列。预览行数不限制运行时分发。</p>{preview.error && <p className="form-error" role="status">{preview.error}</p>}<DistributorTable table={table} maxRows={Number(option.maxRows || 20)} active={Boolean(active)} choose={(row, column) => change({ dataBindings: bindingsOf(option).map(item => item.id === active ? { ...item, cellRef: columnLetter(column) + row, sourceRow: row, sourceCol: table.columns[column], sourceColOrigin: canonical ? 'model-field' : 'column' } : item) })} />{active && <p className="muted">点击单元格填写当前绑定，也可使用方向键移动并按 Enter 选取。</p>}</section>
            <Tabs value={tab} onValueChange={value => { if (tab === 'source' && value !== tab && !validParameters()) return; setTab(value); }} className="distributor-editor"><TabsList aria-label="数据源设置"><TabsTrigger value="bindings">组件绑定</TabsTrigger><TabsTrigger value="source">数据来源</TabsTrigger><TabsTrigger value="transform">数据整理</TabsTrigger><TabsTrigger value="advanced">高级配置</TabsTrigger></TabsList><div ref={fields} className="distributor-settings-fields">
                <TabsContent value="bindings"><DistributorBindings option={option} document={session.getSnapshot().document} sourceId={component.id} columns={table.columns} aliases={aliases} canonical={canonical} active={active} select={setActive} change={change} /></TabsContent>
                <TabsContent value="source"><section className="screen-request-section"><RequestFields request={request} change={changeRequest} global={requestGlobal} component={staged} variables={variables} /></section>{sourceMode(request) === 0 && <TableDataEditor option={{ dataset: Array.isArray(option.dataset) ? { source: option.dataset, sourceHeader: false } : option.dataset }} fieldNames={dataTable(option.dataset).columns} modelSource description="首行默认作为数据；对象数据集可在高级配置中使用 sourceHeader 指定表头。" showJsonEditor={false} edit={update => setOption(before => { const array = Array.isArray(before.dataset), next = { dataset: array ? { source: structuredClone(before.dataset), sourceHeader: false } : structuredClone(before.dataset) }; update(next); return { ...before, dataset: array ? record(next.dataset).source : next.dataset }; })} />}</TabsContent>
                <TabsContent value="transform"><section className="screen-request-section"><TransformFields config={record(request.dataTransformConfig)} template={option.dataset} source={preview.source} component={staged} change={dataTransformConfig => changeRequest({ dataTransformConfig })} /><h3>数据处理脚本</h3>
                    <CodeEditor label="数据源处理脚本" language="javascript" height={200} value={filter} onChange={setFilter} disabled={disabled || preview.identityChanged}
                        ai={{ block: 'dataFilter', onApply: () => setPreviousPreviewFilter(current => current ?? filter) }} />
                    {previousPreviewFilter !== null && previousPreviewFilter !== filter && <Button size="sm" onClick={() => setPreviousPreviewFilter(null)}>预览当前脚本</Button>}
                </section></TabsContent>
                <TabsContent value="advanced">{json('dataset', '静态数据')}{json('request', '请求配置')}</TabsContent>
            </div></Tabs></div>
    </fieldset>{error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled || preview.identityChanged} onClick={() => { try { if (hasDraft) throw Error('请先应用或放弃 JSON 编辑'); if (!validParameters()) return; commitDistributor(session, base, staged, table.columns, actor, global, canonical, requestGlobal); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : '修改数据源失败'); } }}>确认修改</Button></div></DialogContent>;
}

export function DataSourceInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false);
    return <><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开数据源设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <DistributorDialog {...props} close={() => setOpen(false)} />}</Dialog></>;
}
