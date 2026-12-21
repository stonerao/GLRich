import { useCallback, useEffect, useRef, useState } from 'react';
import { useBeforeUnload, useBlocker, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, Save } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { ApiError, readToken } from '../../../api/client';
import { fetchModel, fetchModelSources, saveModel, type DataModel, type ModelSource, type SavedModel } from '../../../api/models';
import { useAuth } from '../../../app/auth';
import { useWorkspacePermission } from '../../../app/permissions';
import { assertActor } from '../../organization/authority';
import { useAction, useResource } from '../useResource';
import { usePendingInputs } from '../pending-inputs';
import { BasicFields } from './BasicFields';
import { modelDraft, newModel, sourceKey, type ModelDraft } from './draft';
import { FieldTable } from './FieldTable';
import { GraphDefinition } from './graph/Definition';
import { PreviewPanel } from './Preview';
import { SqlDefinition } from './sql/Definition';
import { ApiDefinition } from './ApiDefinition';
import { applyFieldRead, type FieldRead } from './field-read';
import { isModelSourceCompatible, savedModelHref } from './source-navigation';
import './styles.css';

const modelDraftIdPattern = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;

function modelTypeForPath(pathname: string, kind: string | undefined, hint: string | null): DataModel['modelType'] {
    const path = pathname.toLowerCase().replace(/\/+$/, ''), routeKind = kind?.toLowerCase(), requested = hint?.toUpperCase();
    if (routeKind === 'api' || path.endsWith('/api-model/create')) return 'API';
    if (routeKind === 'sql' || path.endsWith('/sql-modeling')) return 'SQL';
    if (routeKind !== 'graphical' && !path.endsWith('/graphical-modeling') && (requested === 'SQL' || requested === 'API')) return requested;
    return requested === 'AGGREGATION' ? 'AGGREGATION' : 'DETAIL';
}

async function readSavedDraft(id: string, actorId: string, actor: string, signal?: AbortSignal): Promise<SavedModel | null> {
    assertActor(actor, true);
    const model = await fetchModel(id, signal).catch(reason => {
        if (reason instanceof ApiError && (reason.status === 404 || reason.code === 404)) return null;
        throw reason;
    });
    assertActor(actor, true);
    if (model && (model.id !== id || model.ownerId !== actorId)) throw Error('此草稿标识已被使用，请从模型列表重新开始');
    return model;
}

function ModelEditor({ initial, sources, reload, viewOnly, actor, draftId }: {
    initial: ModelDraft; sources: ModelSource[]; reload: () => void; viewOnly: boolean; actor: string; draftId: string;
}) {
    const auth = useAuth(), navigate = useNavigate(), location = useLocation();
    const [editor, setEditor] = useState<{ model: ModelDraft; notice?: { error?: string; message?: string } }>({ model: initial });
    const [baseline, setBaseline] = useState(() => JSON.stringify(initial)), [tab, setTab] = useState(initial.datasourceId ? 'definition' : 'settings');
    const [definitionBusy, setDefinitionBusy] = useState(false);
    const { model, notice } = editor;
    const currentModel = useRef(model), inputs = usePendingInputs(tab !== 'preview');
    currentModel.current = model;
    const [formulaDirty, setFormulaDirty] = useState(false), [graphDirty, setGraphDirty] = useState(false), [settingsDirty, setSettingsDirty] = useState(false);
    const definitionPending = useRef(false), settingsPending = useRef(false);
    const action = useAction(), [conflict, setConflict] = useState(false);
    const [savePath, setSavePath] = useState(''), [savedDraft, setSavedDraft] = useState<SavedModel | null>(null);
    const readOnly = model.editable === false || viewOnly, disabled = readOnly || action.busy || Boolean(savePath || savedDraft);
    const dirty = baseline !== JSON.stringify(model), blocker = useBlocker(({ currentLocation, nextLocation }) => !savePath && (dirty || formulaDirty || graphDirty || settingsDirty || action.busy || inputs.hasPending()) && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
    useBeforeUnload(useCallback(event => { if (dirty || formulaDirty || graphDirty || settingsDirty || action.busy || inputs.hasPending()) { event.preventDefault(); event.returnValue = ''; } }, [dirty, formulaDirty, graphDirty, settingsDirty, action.busy, inputs.hasPending]));
    const pendingChange = useCallback((pending: boolean) => { definitionPending.current = pending; setDefinitionBusy(pending); if (pending) setEditor(before => before.notice ? { ...before, notice: undefined } : before); }, []);
    const formulaChange = useCallback((pending: boolean) => setFormulaDirty(pending), []);
    const graphChange = useCallback((pending: boolean) => setGraphDirty(pending), []);
    const settingsChange = useCallback((pending: boolean) => { settingsPending.current = pending; setSettingsDirty(pending); }, []);
    const change = (patch: Partial<ModelDraft>) => { setEditor(before => ({ model: { ...before.model, ...patch } })); action.setError(''); setConflict(false); };
    const applyFields = (result: FieldRead) => { setEditor(before => { const outcome = applyFieldRead(before.model, result); return { model: outcome.model, notice: { error: outcome.error, message: outcome.message } }; }); };
    useEffect(() => {
        if (!savePath || readToken() !== actor) return;
        if (blocker.state === 'blocked') blocker.proceed();
        else if (location.pathname !== savePath) void navigate(savePath, { replace: true });
        setSavePath('');
    }, [savePath, navigate, blocker, location.pathname, actor]);
    const changeTab = (next: string) => {
        if (next === tab) return;
        if (readToken() !== actor) { action.setError('登录状态已变化，请重新打开模型'); return; }
        if (graphDirty) { action.setError('请先完成或取消当前表操作'); return; }
        if (settingsPending.current) { action.setError('请先完成或取消当前来源更换'); return; }
        if (inputs.hasPending()) inputs.commitFocused();
        if (settingsPending.current) { action.setError('请先完成或取消当前来源更换'); return; }
        if (inputs.hasPending()) { action.setError('请先修正尚未提交的输入'); return; }
        setTab(next);
    };
    const save = () => {
        if (disabled || definitionPending.current) return;
        if (graphDirty) { action.setError('请先完成或取消当前表操作'); return; }
        if (inputs.hasPending()) inputs.commitFocused();
        if (settingsPending.current) { action.setError('请先完成或取消当前来源更换'); return; }
        if (inputs.hasPending() || formulaDirty) { action.setError('请先完成当前输入或应用计算字段'); return; }
        const value = currentModel.current;
        if (value.id && baseline === JSON.stringify(value)) return;
        if (!value.modelName.trim()) { setTab('settings'); action.setError('请填写模型名称后保存'); return; }
        if (!value.datasourceId || (!value.id && !draftId)) return;
        void action.run(async () => {
            assertActor(actor, !readOnly);
            try {
                const receipt = await saveModel({ ...value, modelName: value.modelName.trim() }, draftId);
                assertActor(actor, !readOnly);
                return { kind: 'saved' as const, receipt };
            } catch (reason) {
                assertActor(actor, !readOnly);
                if (!(reason instanceof ApiError)) throw reason;
                if (reason.code === 'DATA_MODEL_VERSION_CONFLICT') setConflict(true);
                const uncertain = reason.status === 0 || reason.status >= 500;
                const duplicate = reason.status === 409 || reason.code === 409;
                if (value.id || !draftId || (!uncertain && !duplicate)) throw reason;
                const found = await readSavedDraft(draftId, auth.user?.id || '', actor);
                if (found) return { kind: 'recovered' as const, model: found };
                if (uncertain) throw Error('尚未确认模型是否已创建，可以在当前草稿重试');
                throw reason;
            }
        }, result => {
            if (result.kind === 'recovered') { setSavedDraft(result.model); return; }
            const receipt = result.receipt;
            if (receipt.model) {
                const next = modelDraft(receipt.model);
                setEditor({ model: next });
                setBaseline(JSON.stringify(next));
            }
            setSavePath(savedModelHref(receipt.id));
        });
    };
    const ownerId = model.ownerId || auth.user?.id || '', selectedSource = sources.find(source => source.id === model.datasourceId);
    const formulaSourceType = ['file', 'access', 'httpsource'].includes((selectedSource?.sourceType || model.sourceType || '').toLowerCase()) ? 'MYSQL' : selectedSource?.datasourceType || model.datasourceType;
    return <main ref={inputs.root} {...inputs.events} className="model-editor"><header className="model-editor-heading"><div className="model-inline-actions"><Button variant="ghost" disabled={action.busy} onClick={() => navigate('/glrich/datamanagement')}><ArrowLeft size={16} />数据集</Button>
        <div className="model-editor-title"><h1>{model.id ? model.modelName : '新建数据模型'}</h1><p className="muted" role="status">{model.editable === false ? '共享模型 · 只读' : viewOnly ? '只读查看' : dirty || inputs.dirty || formulaDirty || graphDirty || settingsDirty ? '有未保存更改' : model.id ? '已保存 · v' + model.version : '草稿'}{action.busy ? ' · 正在保存' : ''}</p></div></div>
        {!readOnly && <Button variant="primary" disabled={disabled || definitionBusy || graphDirty || settingsDirty || !model.datasourceId || Boolean(model.id && !dirty && !inputs.dirty && !formulaDirty)} onClick={save}>{action.busy ? <Spinner /> : <Save size={15} />}保存模型</Button>}</header>
        {savedDraft && <section className="model-action-error" aria-label="创建回执"><p role="status">此草稿已对应模型「{savedDraft.modelName}」。</p>
            <Button onClick={() => setSavePath(savedModelHref(savedDraft.id))}>打开已保存模型</Button></section>}
        {action.error && <div role="alert" className="model-action-error"><p className="form-error">{action.error}</p>{conflict && <Button disabled={action.busy} onClick={reload}>重新读取服务端版本（放弃当前草稿）</Button>}</div>}
        {definitionBusy && <p className="muted" role="status">正在读取字段或校验查询，完成后可保存。</p>}
        {notice?.error ? <p role="alert" className="form-error">{notice.error}</p> : notice?.message ? <p role="status" className="muted">{notice.message}</p> : null}
        <Tabs value={tab} onValueChange={changeTab}><TabsList aria-label="模型编辑区域"><TabsTrigger value="definition">建模与字段</TabsTrigger><TabsTrigger value="settings">模型信息</TabsTrigger><TabsTrigger value="preview">数据预览</TabsTrigger></TabsList>
            <TabsContent value="definition">
                {model.modelType === 'API' ? <ApiDefinition model={model} change={change} applyFields={applyFields} onPendingChange={pendingChange} disabled={disabled} readOnly={model.editable === false} sessionToken={actor} /> :
                    model.modelType === 'SQL' ? <SqlDefinition model={model} source={selectedSource} actor={auth.user} change={change} applyFields={applyFields} onPendingChange={pendingChange} disabled={disabled} readOnly={readOnly} preview={() => changeTab('preview')} sessionToken={actor} /> :
                    <GraphDefinition model={model} source={selectedSource} actor={auth.user} change={change} onDraftChange={graphChange} disabled={disabled} readOnly={readOnly} />}
                <FieldTable fields={model.fields} change={fields => change({ fields })} disabled={disabled} sql={model.modelType === 'SQL'} api={model.modelType === 'API'} factTable={model.factTable} sourceType={formulaSourceType} sourceIdentity={JSON.stringify([model.id, sourceKey(model), model.factTable])} onFormulaDraftChange={formulaChange} /></TabsContent>
            <TabsContent value="settings"><BasicFields model={model} change={change} sources={sources} ownerId={ownerId} actor={auth.user} disabled={disabled} onPendingChange={settingsChange} /></TabsContent>
            <TabsContent value="preview">{savedDraft ? <EmptyState title="请打开已保存模型以预览" /> : <PreviewPanel model={model} saved={readOnly} sessionToken={actor} />}</TabsContent>
        </Tabs>
        {blocker.state === 'blocked' && <Dialog open onOpenChange={open => { if (!open && !action.busy) blocker.reset(); }}><DialogContent title="离开未保存的模型？" description="当前修改尚未保存，离开将放弃这份草稿。"><p>{action.busy ? '保存正在进行，请等待回执。' : '可以继续编辑并保存，或放弃修改后离开。'}</p><div className="dialog-actions"><Button disabled={action.busy} onClick={() => blocker.reset()}>继续编辑</Button><Button variant="danger" disabled={action.busy} onClick={() => blocker.proceed()}>放弃并离开</Button></div></DialogContent></Dialog>}
    </main>;
}

export function ModelEditorRoute() {
    const { user } = useAuth(), permission = useWorkspacePermission(), navigate = useNavigate();
    const { modelId, kind } = useParams(), [params, setParams] = useSearchParams(), location = useLocation();
    const id = modelId || params.get('modelId') || params.get('id') || '', sourceId = params.get('datasourceId') || '';
    const readOnly = params.get('readonly') === 'true', hint = params.get('modelType');
    const type = modelTypeForPath(location.pathname, kind, hint), actor = permission.actor, canManage = permission.allows('datamanagement:manage');
    const claimedDraft = params.get('draftId') || '', draftId = modelDraftIdPattern.test(claimedDraft) ? claimedDraft.toLowerCase() : '';
    const newDraft = useRef<{ key: string; id: string } | null>(null);
    useEffect(() => {
        if (id || draftId || readOnly || !canManage) return;
        if (newDraft.current?.key !== location.key) newDraft.current = { key: location.key, id: crypto.randomUUID() };
        const next = new URLSearchParams(params);
        next.set('draftId', newDraft.current.id);
        setParams(next, { replace: true });
    }, [id, draftId, readOnly, canManage, location.key, params, setParams]);
    const resource = useResource(JSON.stringify([id, draftId, sourceId, type, user?.id]), async signal => {
        assertActor(actor, true);
        const existing = id ? fetchModel(id, signal) :
            draftId === newDraft.current?.id ? Promise.resolve(null) : readSavedDraft(draftId, user?.id || '', actor, signal);
        const [sources, model] = await Promise.all([fetchModelSources(signal), existing]);
        assertActor(actor, true);
        if (id && model?.id !== id) throw Error('服务端返回的模型与当前地址不一致');
        const source = sources.find(item => item.id === sourceId && item.status === 1 && isModelSourceCompatible(item, type));
        return { sources, initial: model ? modelDraft(model) : newModel(type, source) };
    }, !permission.identityChanged && Boolean(id || draftId));
    const [generation, setGeneration] = useState(0), initial = resource.data?.initial;
    const recovered = !id && initial?.id;
    useEffect(() => {
        if (recovered && readToken() === actor) void navigate(savedModelHref(recovered, readOnly), { replace: true });
    }, [recovered, actor, navigate, readOnly]);
    if (permission.identityChanged) return <EmptyState title="登录状态已变化" description={permission.error} />;
    if (permission.loading && !id) return <div className="list-loading"><Spinner showLabel label="读取模型管理权限" /></div>;
    if ((!id && !draftId && !readOnly && canManage) || resource.loading || recovered) return <div className="list-loading"><Spinner showLabel label="读取模型编辑器" /></div>;
    if (resource.error) return <EmptyState title="模型无法打开" description={resource.error} action={<Button onClick={resource.reload}>重新读取</Button>} />;
    if (!id && (readOnly || !canManage)) return <EmptyState title={readOnly ? '请选择已保存的模型' : '无法创建模型'}
        description={permission.error || (readOnly ? '只读入口需要已保存的模型。' : '当前账号可以查看已授权的模型。')}
        action={permission.error ? <Button onClick={permission.retry}>重试</Button> : <Button onClick={() => navigate('/glrich/datamanagement')}>返回数据集</Button>} />;
    if (!resource.data || !initial) return <EmptyState title="模型无法打开" action={<Button onClick={resource.reload}>重新读取</Button>} />;
    return <ModelEditor key={JSON.stringify([id, draftId, sourceId, type, readOnly, user?.id, generation])}
        initial={initial} sources={resource.data.sources} actor={actor} draftId={draftId} viewOnly={readOnly || !canManage}
        reload={() => { resource.reload(); setGeneration(value => value + 1); }} />;
}
