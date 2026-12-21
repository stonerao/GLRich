import { useRef, useState } from 'react';
import { SlidersHorizontal, Sparkles } from 'lucide-react';
import { findComponentById, locateComponents, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Badge, Button, Dialog, DialogContent, Panel, PanelBody, PanelHeader, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { RequestFields } from './Fields';
import { changesRequestFieldLayout, focusInvalidParameter } from './parameters/Table';
import { TransformFields } from './TransformFields';
import { canChangeSourceMode, klineSourceRequestChanged, resetKLineSourceInterval } from './mode';
import { activateExplicitSource, hasExplicitSourceState, sourceStateChanged } from './source-state';
import { resolvePondRequest, sourceMode, requestSourceOptions } from './request';
import { updateDataBinding } from './project/binding';
import { useComponentSource, useCurrentComponentSource, usePageControlContext } from './provider';
import { useAgent } from '../../../features/agent/Provider';
import { prepareBindingContext } from '../../../features/agent/artifacts/binding/context';
import { CodeEditor } from '../../../shared/code-editor';
import { requestVariableOptions } from './RequestVariables';
import { useRequestPreview } from './preview/useRequestPreview';
import { RequestPreviewPanel } from './preview/Panel';
import { DatasetSettings } from './content/Editor';
import { RequestSummary } from './Summary';
import { FieldMappingSettings } from './mapping/Fields';
import { TransformOverview, TransformPreview } from './transform/Panel';
import { TransformMatchPanel } from './transform/MatchPanel';
import { clearedTransform, previewTransform } from './transform/model';
import { readToken } from '../../../api/client';
import { PondManager } from './pond/Manager';
import { commitGlobalRequests } from './pond/model';
import { PondControllerSettings } from './pond/Controller';
import { GlobalRequestFields } from './GlobalFields';
import { ModelSummary } from './model/Summary';
import { modelBindingIssue } from './model/constraints';
import { parseJsonDraft, useJsonDraft } from './jsonDraft';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { useSettingsAI } from '../ai-settings/useSettingsAI';
import { requestSettingsFields, verifyRequestSettings } from '../ai-settings/data-fields';
import './styles.css';

function AdvancedEditor({ value, apply, draft, error }: { value: unknown; apply: (value: DataRecord) => void; draft: ReturnType<typeof useJsonDraft>; error: (value: string) => void }) {
    const raw = draft.draft;
    return <section className="screen-request-section"><h3>高级配置</h3>
        <CodeEditor label="高级请求配置 JSON" language="json" height={280} value={draft.text} onChange={draft.change} />
        {draft.stale && <p role="status" className="muted">配置已变化；请取消当前 JSON 编辑后重新输入。</p>}
        {raw !== null && <div className="screen-request-actions"><Button variant="secondary" onClick={() => { draft.discard(); error(''); }}>取消 JSON 编辑</Button><Button onClick={() => {
            try { const parsed = parseJsonDraft(raw, value); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('配置必须是 JSON 对象'); apply(parsed as DataRecord); draft.discard(); error(''); }
            catch (reason) { error(reason instanceof Error ? reason.message : 'JSON 配置无效'); }
        }}>应用 JSON 到草稿</Button></div>}
    </section>;
}

function ComponentDialog({ component, session, close, disabled }: { component: ScreenComponent; session: ScreenSession; close: () => void; disabled?: boolean }) {
    const [base] = useState(() => ({ request: component.request, filter: component.filter, dataset: component.option.dataset, option: component.option }));
    const [request, setRequest] = useState(() => structuredClone(record(component.request))), [filter, setFilter] = useState(String(component.filter || ''));
    const [previousPreviewFilter, setPreviousPreviewFilter] = useState<string | null>(null);
    const previewFilter = previousPreviewFilter ?? filter;
    const [error, setError] = useState(''), [tab, setTab] = useState('source'), raw = useJsonDraft(request);
    const markDraftInput = useStagedDraftRegistration(raw.draft !== null || JSON.stringify(request) !== JSON.stringify(record(base.request)) || filter !== String(base.filter || ''), close);
    const global = record(usePageControlContext()?.document.requestGlobalConfig ?? session.getSnapshot().document.requestGlobalConfig);
    const modelError = sourceMode(request) === 3 ? modelBindingIssue(record(request.dataModelConfig), component) : '';
    const variables = requestVariableOptions(session.getSnapshot().document.editCanvasConfig);
    const fields = useRef<HTMLDivElement>(null);
    const staged = { ...component, request, filter: previewFilter };
    const preview = useRequestPreview(staged);
    const currentSource = useCurrentComponentSource(staged);
    const staticMode = sourceMode(request) === 0;
    const staticData = sourceMode(base.request) !== 0 && Object.hasOwn(request, 'staticDataset') ? request.staticDataset : component.option.dataset;
    const localSource = staticData === undefined ? undefined : { data: staticData, response: staticData };
    const transformSource = staticMode ? localSource : preview.result || currentSource;
    const validParameters = () => {
        if (!focusInvalidParameter(fields.current)) return true;
        setError('请补全请求参数的名称和值'); return false;
    };
    const change = (patch: DataRecord) => { if (changesRequestFieldLayout(request, patch) && !validParameters()) return; setRequest(before => ({ ...before, ...patch })); setError(''); };
    const prepareRequest = () => {
        if (!validParameters()) return false;
        if (raw.draft !== null) { setError('请先应用或取消 JSON 编辑'); return false; }
        if (modelError) { setError(modelError); return false; }
        setError('');
        return true;
    };
    const send = () => { if (prepareRequest()) { setTab('preview'); void preview.send(); } };
    const apply = () => {
        try {
            if (focusInvalidParameter(fields.current)) throw Error('请补全请求参数的名称和值');
            if (fields.current?.querySelector('[data-template-loading="true"]')) throw Error('组件默认模板正在加载，请稍后确认');
            if (raw.draft !== null) throw Error('请先应用或取消 JSON 编辑');
            if (modelError) throw Error(modelError);
            const snapshot = session.getSnapshot(), location = locateComponents(snapshot.document).find(item => item.component.id === component.id);
            if (!location) throw Error('组件已被移除');
            const current = findComponentById(snapshot.document, component.id)!;
            if (current.request !== base.request || current.filter !== base.filter) throw Error('数据配置在编辑期间已改变，请关闭后重新打开');
            if (current.option.dataset !== base.dataset) throw Error('组件数据在编辑期间已改变，请关闭后重新打开');
            if (!canChangeSourceMode(current, sourceMode(request), sourceMode(base.request))) throw Error('当前组件不支持切换到该数据来源');
            const reactivatesSource = sourceMode(request) !== 0 && JSON.stringify(request) !== JSON.stringify(record(base.request)) && hasExplicitSourceState(current);
            if (reactivatesSource && sourceStateChanged(current.option, base.option)) throw Error('数据状态在编辑期间已改变，请关闭后重新打开');
            if (filter.trim()) new Function('data', 'res', filter);
            if (filter !== String(base.filter || '') && filter.trim() && transformSource) previewTransform(record(request.dataTransformConfig), transformSource, component, filter);
            const leaf = resolvePondRequest(request, global);
            const body = record(record(leaf.requestParams).Body);
            if (sourceMode(leaf) === 1 && leaf.requestParamsBodyType === 'json' && typeof body.json === 'string' && body.json.trim() && !body.json.includes('{{') && !body.json.startsWith('javascript:')) JSON.parse(body.json);
            updateDataBinding(session, component.id, global, '修改组件数据请求', draft => {
                draft.request = request;
                if (filter !== String(base.filter || '')) draft.filter = filter;
                if (sourceMode(request) === 0 && sourceMode(base.request) !== 0 && Object.hasOwn(request, 'staticDataset')) draft.option = { ...draft.option, dataset: structuredClone(request.staticDataset) };
                if ((draft.key || draft.chartConfig?.key) === 'KLine' && (klineSourceRequestChanged(base.request, request) || filter !== String(base.filter || ''))) resetKLineSourceInterval(draft);
                if (reactivatesSource) activateExplicitSource(draft);
            });
            close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '应用数据请求失败'); }
    };
    const ai = useSettingsAI({ component, session, disabled, area: '数据与请求 · ' + ({ source: '数据来源', transform: '数据整理', advanced: '高级配置', preview: '请求预览' }[tab] ?? '数据来源'),
        revisionContext: String(sourceMode(request)) + ':' + String(record(request.dataModelConfig).modelId || ''),
        draft: request, update: next => { setRequest(next); setError(''); },
        fields: (draft, signal) => requestSettingsFields(draft, component, signal), validate: verifyRequestSettings,
        blockedReason: raw.draft !== null ? '请先应用或取消 JSON 编辑。' : undefined });
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="screen-request-dialog" title="数据与请求" headerActions={ai.action} onInputCapture={markDraftInput} description="编辑数据来源、刷新方式和响应整理；确认后可整体撤销。">
        {ai.panel}
        <Tabs value={tab} onValueChange={value => { if (tab === 'source' && value !== tab && !validParameters()) return; setTab(value); }}><TabsList aria-label="数据请求设置">
            <TabsTrigger value="source">数据来源</TabsTrigger><TabsTrigger value="transform">数据整理</TabsTrigger><TabsTrigger value="advanced">高级配置</TabsTrigger>{sourceMode(request) !== 0 && <TabsTrigger value="preview">请求预览</TabsTrigger>}
        </TabsList><div className="screen-request-body" ref={fields}>
            <TabsContent value="source"><GlobalDataSettings session={session} /><section className="screen-request-section"><RequestFields request={request} change={change} global={global} component={component} variables={variables} /></section></TabsContent>
            <TabsContent value="transform">
                <TransformMatchPanel component={staged} projectId={String(session.getSnapshot().document.editCanvasConfig.projectId || '')}
                    pageUid={String(session.getSnapshot().document.editCanvasConfig.pageUid || '')} preview={preview}
                    currentSource={staticMode ? localSource : currentSource} staticMode={staticMode}
                    disabled={disabled || Boolean(modelError)} prepare={prepareRequest} change={dataTransformConfig => change({ dataTransformConfig })} />
                <TransformOverview config={record(request.dataTransformConfig)} filter={filter} clear={() => { change({ dataTransformConfig: clearedTransform(record(request.dataTransformConfig)) }); setFilter(''); setPreviousPreviewFilter(null); }} />
                <div className="screen-transform-layout"><div><section className="screen-request-section"><TransformFields config={record(request.dataTransformConfig)} template={component.option.dataset} source={transformSource} component={component} change={dataTransformConfig => change({ dataTransformConfig })} /></section>
                    <section className="screen-request-section"><h3>数据处理脚本</h3><CodeEditor label="数据处理脚本" language="javascript" height={200} value={filter} onChange={value => { setFilter(value); setError(''); }}
                        ai={{ block: 'dataFilter', onApply: () => setPreviousPreviewFilter(current => current ?? filter) }} />
                        {previewFilter !== filter && <Button size="sm" onClick={() => setPreviousPreviewFilter(null)}>预览当前脚本</Button>}</section></div>
                    <TransformPreview config={record(request.dataTransformConfig)} filter={previewFilter} source={transformSource} component={component} /></div>
            </TabsContent>
            <TabsContent value="advanced"><AdvancedEditor value={request} apply={setRequest} draft={raw} error={setError} /></TabsContent>
            {sourceMode(request) !== 0 && <TabsContent value="preview"><RequestPreviewPanel preview={preview} /></TabsContent>}
        </div></Tabs>
        {(error || modelError) && <p className="form-error" role="alert">{error || modelError}</p>}
        <div className="screen-request-actions">{sourceMode(request) !== 0 && <Button variant="secondary" disabled={preview.loading || Boolean(modelError)} onClick={send}>发送请求</Button>}<Button variant="secondary" onClick={close}>取消</Button><Button disabled={Boolean(modelError)} onClick={apply}>确认应用</Button></div>
    </DialogContent></Dialog>;
}

export function ComponentDataSettings({ component, session, disabled }: { component: ScreenComponent; session: ScreenSession; disabled?: boolean }) {
    const [open, setOpen] = useState(false), mode = sourceMode(component.request);
    const agent = useAgent(), source = useComponentSource(component), [preparing, setPreparing] = useState(false), [error, setError] = useState('');
    const sourceLabel = requestSourceOptions.find(item => Number(item.value) === (mode === 3 ? 4 : mode))?.label || '未知数据源';
    return <Panel density="compact" className="screen-data-source">
        <PanelHeader title="数据来源" actions={<Badge>{sourceLabel}</Badge>} />
        <PanelBody className="screen-inspector-panel-body">
            <RequestSummary component={component} global={record(session.getSnapshot().document.requestGlobalConfig)} />
            {mode === 3 && <ModelSummary component={component} config={record(record(component.request).dataModelConfig)} />}
            <div className="screen-data-source-actions">
                <Button className="screen-inspector-primary-action" size="sm" disabled={disabled} onClick={() => setOpen(true)}><SlidersHorizontal size={14} aria-hidden="true" />数据与请求</Button>
                <PondControllerSettings component={component} session={session} disabled={disabled} />
                <DatasetSettings component={component} session={session} disabled={disabled} />
                <FieldMappingSettings component={component} session={session} disabled={disabled} />
            </div>
            {agent?.client && <div className="screen-data-source-ai">
                {mode === 0 ? <p className="muted"><Sparkles size={14} aria-hidden="true" />切换到请求数据后可使用 AI 字段匹配。</p> :
                    <Button variant="ghost" size="sm" loading={preparing} disabled={disabled || !source.available} onClick={() => {
                        setPreparing(true); setError(''); void prepareBindingContext(session, component.id, source).then(async context => {
                            session.select([component.id]); await agent.client!.prepareBinding(context);
                        }).catch(reason => setError(reason instanceof Error ? reason.message : '准备绑定上下文失败')).finally(() => setPreparing(false));
                    }}>{!preparing && <Sparkles size={14} aria-hidden="true" />}{preparing ? '正在读取字段…' : 'AI 字段匹配'}</Button>}
            </div>}
            {error && <p className="form-error" role="alert">{error}</p>}
        </PanelBody>
        {open && <ComponentDialog key={component.id} component={component} session={session} disabled={disabled} close={() => setOpen(false)} />}
    </Panel>;
}

function GlobalDialog({ session, close }: { session: ScreenSession; close: () => void }) {
    const fields = useRef<HTMLDivElement>(null);
    const [base] = useState(() => session.getSnapshot().document.requestGlobalConfig);
    const [config, setConfig] = useState(() => structuredClone(record(base)));
    const [owner] = useState(() => ({ session, token: readToken() }));
    const [error, setError] = useState(''), raw = useJsonDraft(config);
    const markDraftInput = useStagedDraftRegistration(raw.draft !== null || JSON.stringify(config) !== JSON.stringify(record(base)), close);
    const variables = requestVariableOptions(session.getSnapshot().document.editCanvasConfig);
    const change = (patch: DataRecord) => { setConfig(before => ({ ...before, ...patch })); setError(''); };
    const apply = () => {
        try {
            if (focusInvalidParameter(fields.current)) throw Error('请补全请求参数的名称和值');
            if (raw.draft !== null) throw Error('请先应用或取消 JSON 编辑');
            if (session !== owner.session || readToken() !== owner.token) throw Error('编辑身份已变化，请重新打开全局请求配置');
            commitGlobalRequests(session, base, config); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '应用全局数据请求失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="全局数据请求" onInputCapture={markDraftInput} description="设置当前页面共用的请求来源、刷新和公共接口。" className="screen-request-dialog">
        <div className="screen-request-body" ref={fields}>
            <GlobalRequestFields config={config} change={change} variables={variables} />
            <PondManager config={config} change={change} document={session.getSnapshot().document} variables={variables} beforeSelect={() => {
                if (focusInvalidParameter(fields.current)) { setError('请补全请求参数的名称和值'); return false; }
                setError(''); return true;
            }} />
            <AdvancedEditor value={config} apply={value => { if (focusInvalidParameter(fields.current)) throw Error('请补全请求参数的名称和值'); setConfig(value); }} draft={raw} error={setError} />
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="screen-request-actions"><Button variant="secondary" onClick={close}>取消</Button><Button onClick={apply}>确认应用</Button></div>
    </DialogContent></Dialog>;
}
export function GlobalDataSettings({ session }: { session: ScreenSession }) {
    const [open, setOpen] = useState(false);
    return <><Button variant="secondary" onClick={() => setOpen(true)}>全局数据请求</Button>{open && <GlobalDialog session={session} close={() => setOpen(false)} />}</>;
}
