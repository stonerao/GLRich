import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { Button, CommitTextField, Dialog, DialogContent, EmptyState, FieldRow, Input, Spinner, Switch } from '@w3d/ui';
import { record } from '@w3d/screen-core';
import { fetchAccess, fetchDatabases, fetchFiles, saveAccess, type AccessDefinition, type AccessResult, type DbSource, type FileSource } from '../../../api/data-access';
import type { DatasetDraft } from '../../../api/access-dataset';
import { readToken } from '../../../api/client';
import { useResource } from '../useResource';
import { usePendingInputs } from '../pending-inputs';
import { AccessDraftButton } from '../ai-draft/AccessButton';
import { DraftGuard } from './DraftGuard';
import { createNode, effectiveAccessMode } from './pipeline/document';
import { SourceSamplePicker } from './pipeline/NodePreview';
import { useDataPermissions } from './permissions';
import { ResponseCandidates } from './structure/ResponseCandidates';
import { responseCandidatePatch, responseCandidates, responseSourceKey, type ResponseSample } from './structure/response';
import { AccessSources } from './Sources';
import { ResultWorkspace } from './ResultWorkspace';
import './styles.css';
import '../models/styles.css';

function Editor({ initial, databases, files }: { initial: AccessDefinition; databases: DbSource[]; files: FileSource[] }) {
    const [model, setModel] = useState(initial);
    const [baseline, setBaseline] = useState(initial);
    const [receipt, setReceipt] = useState('');
    const [sample, setSample] = useState<(ResponseSample & { response: unknown }) | null>(null);
    const [datasetDirty, setDatasetDirty] = useState(false);
    const [busy, setBusy] = useState(false);
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [error, setError] = useState('');
    const current = useRef(model);
    current.current = model;
    const inputs = usePendingInputs(true);
    const permissions = useDataPermissions();
    const navigate = useNavigate();
    const dirty = JSON.stringify(model) !== JSON.stringify(baseline);
    const writable = permissions.canManage && (!model.id || permissions.owns(model.ownerId));
    const disabled = !writable || busy;
    const change = (patch: Partial<AccessDefinition>) => {
        setModel(before => ({
            ...before, ...patch,
            ...(patch.httpConfig && patch.httpConfig.sourceId !== before.httpConfig?.sourceId ? { folderId: null } : {}),
        }));
        setError('');
    };

    const actor = readToken();
    const sourceKey = responseSourceKey(model, actor);
    const currentSample = sample?.source === sourceKey ? sample : null;
    const hasHttpSample = Boolean(writable && model.sourceType === 'http' && effectiveAccessMode(model) !== 'pipeline');
    const structure = record(model.blueprintData?.outputStructure);
    const onSample = (result: AccessResult | null) => {
        if (!hasHttpSample || !result || !Object.hasOwn(result, 'previewResponse') || readToken() !== actor) {
            setSample(null);
            return;
        }
        setSample({ source: sourceKey, response: result.previewResponse, candidates: responseCandidates(result.previewResponse) });
    };
    const prepare = () => {
        if (inputs.hasPending()) inputs.commitFocused();
        if (inputs.hasPending()) {
            setError('请先修正尚未提交的输入');
            return false;
        }
        setError('');
        return true;
    };
    const save = async (datasetDraft?: DatasetDraft) => {
        const value = current.current;
        if (!value.accessName.trim()) {
            setSettingsOpen(false);
            setError('请填写数据集名称');
            return false;
        }
        const saved = await saveAccess({
            ...value, accessName: value.accessName.trim(), accessCode: value.accessCode.trim() || initial.accessCode,
        }, baseline, datasetDraft);
        if (readToken() !== actor) throw Error('登录身份已变化，请重新打开接入');
        setModel(saved);
        setBaseline(saved);
        if (!initial.id) setReceipt(saved.id!);
        return true;
    };
    useEffect(() => {
        if (receipt) navigate('/glrich/dataaccess/edit/' + encodeURIComponent(receipt), { replace: true });
    }, [receipt, navigate]);

    return <main ref={inputs.root} {...inputs.events} className="access-page">
        <header className="model-editor-heading">
            <div className="access-actions">
                <Button asChild variant="ghost"><Link to="/glrich/datamanagement"><ArrowLeft size={15} />数据集</Link></Button>
                <div className="access-editor-title">
                    {writable ? <CommitTextField label="数据集名称" placeholder="填写数据集名称" value={model.accessName} disabled={disabled}
                        onValueCommit={accessName => change({ accessName })} /> : <h1>{model.accessName}</h1>}
                    <span className="muted" role="status">
                        {!writable ? permissions.permissions.loading ? '读取权限…' : '只读'
                            : dirty || datasetDirty || inputs.dirty ? '有未保存更改' : model.id ? '已保存' : '草稿'}
                    </span>
                </div>
            </div>
            {writable && <div className="access-actions">
                <AccessDraftButton model={model} databases={databases} files={files} disabled={busy || datasetDirty || inputs.dirty} apply={change} />
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setSettingsOpen(true)}>数据集设置</Button>
            </div>}
        </header>
        {error && !settingsOpen && <p role="alert" className="form-error">{error}</p>}
        {permissions.permissions.error && <p role="alert" className="form-error">权限读取失败 {permissions.permissions.error}
            <Button onClick={permissions.permissions.reload}>重试权限</Button></p>}
        <div className="access-workspace">
            <AccessSources model={model} databases={databases} files={files} disabled={disabled} change={change}
                sourceSample={hasHttpSample && currentSample && <SourceSamplePicker sample={currentSample.response} disabled={disabled}
                    apply={candidate => { if (model.httpConfig) change({ httpConfig: { ...model.httpConfig, responsePath: candidate.path } }); }} />} />
            <ResultWorkspace key={actor} model={model} savedModel={baseline} writable={writable} configDirty={dirty} pendingInput={inputs.dirty}
                change={change} prepare={prepare} save={save} onSample={onSample} onBusy={setBusy} onDirty={setDatasetDirty}
                fieldSample={hasHttpSample && currentSample && <ResponseCandidates sample={currentSample}
                    currentPath={model.httpConfig?.responsePath || ''} disabled={disabled}
                    configuration={JSON.stringify([model.httpConfig, model.outputFields, structure, model.resultType])}
                    hasMappings={Boolean(model.outputFields?.length || (Array.isArray(structure.sourceFields) && structure.sourceFields.length)
                        || (Array.isArray(structure.dimensions) && structure.dimensions.length))}
                    apply={(candidate, template, includeFields) => change(responseCandidatePatch(model, candidate, template, includeFields))} />} />
        </div>
        {settingsOpen && <Dialog open onOpenChange={setSettingsOpen}>
            <DialogContent title="数据集设置">
                <FieldRow label="数据集编码" hint="供图表引用，保存后固定。"><Input aria-label="数据集编码" value={model.accessCode}
                    disabled={disabled || Boolean(model.id)} onChange={event => change({ accessCode: event.target.value })} /></FieldRow>
                {model.id && <FieldRow label="启用接入"><Switch aria-label="启用接入" disabled={disabled} checked={model.status === 1}
                    onCheckedChange={enabled => change({ status: enabled ? 1 : 0 })} /></FieldRow>}
                <FieldRow label="备注"><CommitTextField label="接入备注" value={model.remark} disabled={disabled} multiline
                    onValueCommit={remark => change({ remark })} /></FieldRow>
                {error && <p role="alert" className="form-error">{error}</p>}
                <div className="dialog-actions"><Button onClick={() => { if (prepare()) setSettingsOpen(false); }}>完成</Button></div>
            </DialogContent>
        </Dialog>}
        <DraftGuard dirty={(dirty || datasetDirty) && !receipt} busy={busy && !receipt} pending={receipt ? undefined : inputs.hasPending} />
    </main>;
}

export function AccessEditorRoute() {
    const { accessId } = useParams();
    const [params] = useSearchParams();
    const sourceType = params.get('sourceType');
    const httpSourceId = params.get('httpSourceId');
    const key = JSON.stringify([accessId, params.toString()]);
    const resource = useResource(key, async signal => {
        const initialDraft: AccessDefinition = {
            accessCode: 'ds_' + crypto.randomUUID().replaceAll('-', ''), accessName: '', sourceType: sourceType === 'file' || sourceType === 'http' ? sourceType : 'db',
            dbCode: params.get('dbCode') || '', fileSourceId: params.get('fileSourceId') || '', folderId: params.get('folderId'),
            mode: params.get('mode') === 'pipeline' ? 'pipeline' : 'table', resultType: 'list',
            sortOrder: 0, status: 1, inputParams: [], outputFields: [], blueprintData: {},
            httpConfig: { ...(sourceType === 'http' && httpSourceId ? { sourceId: httpSourceId } : {}), method: 'GET', url: '', bodyType: 'none' },
        };
        if (!accessId && initialDraft.mode === 'pipeline') {
            const source = createNode('source', initialDraft);
            initialDraft.blueprintData = { pipeline: { version: 1, rowLimit: 5000, nodes: [source], outputNode: source.id } };
        }
        const [databases, files, initial] = await Promise.all([
            fetchDatabases(signal), fetchFiles(signal), accessId ? fetchAccess(accessId, signal) : Promise.resolve(initialDraft),
        ]);
        return { databases, files, initial };
    });
    if (resource.loading) return <div className="list-loading"><Spinner showLabel label="读取接入编辑器" /></div>;
    if (resource.error || !resource.data) return <EmptyState title="接入无法打开" description={resource.error}
        action={<Button onClick={resource.reload}>重新读取</Button>} />;
    return <Editor key={key} {...resource.data} />;
}
