import { useEffect, useState, type ReactNode } from 'react';
import { Play, Save } from 'lucide-react';
import { Button, Dialog, DialogContent, EmptyState, FieldRow, Select, Spinner } from '@w3d/ui';
import { record, type DataRecord } from '@w3d/screen-core';
import { readEditableDataset, runAccessDraft, type AccessRun, type DatasetDraft } from '../../../api/access-dataset';
import { readToken } from '../../../api/client';
import { executeAccess, type AccessDefinition, type AccessResult } from '../../../api/data-access';
import { useAction, useResource } from '../useResource';
import { DatasetView } from './dataset/View';
import { datasetOrigins } from './dataset/origins';
import { hasUniqueKeys, inferPrimaryKey, namesOf, sameValue } from './dataset/values';
import { OutputFields, OutputStructure } from './OutputFields';
import { browserParameterEnvironment, resolveAccessParameters } from './parameters/resolve';
import { effectiveAccessMode } from './pipeline/document';
import type { PipelineDocument } from './pipeline/types';
import { ResultTypeField, ResultView, RunParameterFields } from './Results';
import { hasResultBlueprint, useBranches, withBranchLayout, type BlueprintSettings } from './blueprint/branches';
import { BlueprintWorkspace } from './blueprint/Workspace';

type ResultWorkspaceProps = {
    model: AccessDefinition;
    savedModel: AccessDefinition;
    writable: boolean;
    configDirty: boolean;
    pendingInput: boolean;
    fieldSample?: ReactNode;
    change: (patch: Partial<AccessDefinition>) => void;
    prepare: () => boolean;
    save: (draft?: DatasetDraft) => Promise<boolean>;
    onBusy: (value: boolean) => void;
    onDirty: (value: boolean) => void;
    onSample: (result: AccessResult | null) => void;
};

function executionKey(model: AccessDefinition) {
    const blueprint = record(model.blueprintData);
    return JSON.stringify([
        model.mode, model.sourceType, model.dbCode, model.fileSourceId, model.tableName, model.physicalTableName,
        model.sqlText, model.httpConfig, model.inputParams, model.outputFields, model.resultType,
        blueprint.pipeline, blueprint.pipelineDesigner, blueprint.outputStructure,
    ]);
}

export function ResultWorkspace({ model, savedModel, writable, configDirty, pendingInput, fieldSample, change, prepare, save, onBusy, onDirty, onSample }: ResultWorkspaceProps) {
    const action = useAction();
    const [settingsOpen, setSettingsOpen] = useState(false);
    const [showBlueprint, setShowBlueprint] = useState(false);
    const [overrides, setOverrides] = useState<DataRecord>({});
    const [run, setRun] = useState<{ key: string; response: AccessRun }>();
    const [editing, setEditing] = useState(false);
    const [edits, setEdits] = useState<{ key: string; rows: DataRecord[] }>();
    const [selectedKey, setSelectedKey] = useState('');
    const pipelineMode = effectiveAccessMode(model) === 'pipeline';
    const actor = readToken();
    const blueprint = record(model.blueprintData);
    const hasBlueprint = hasResultBlueprint(blueprint);
    const currentConfig = executionKey(model);
    const key = JSON.stringify([actor, model.id, currentConfig, overrides]);
    const stored = useResource((model.id || '') + ':' + actor, signal => readEditableDataset(model.id!, signal), Boolean(model.id) && writable && pipelineMode);
    const snapshot = stored.data?.snapshot;
    const currentRun = run?.key === key ? run.response : undefined;
    const prepared = currentRun?.prepared;
    const base = prepared ?? snapshot;
    const sourceRows = prepared?.run.sourceRows ?? snapshot?.sourceRows ?? [];
    const edited = edits?.rows;
    const rows = edited ?? base?.rows ?? [];
    const primaryKey = base?.primaryKey || selectedKey || inferPrimaryKey(sourceRows);
    const validKey = Boolean(base) && hasUniqueKeys(sourceRows, primaryKey);
    const result = run?.response.result ?? stored.data?.result;
    const stale = Boolean((run && !currentRun) || (edits && edits.key !== key)
        || (!currentRun && snapshot && currentConfig !== executionKey(savedModel)));
    const renderEditor = Boolean(base) && editing && !stale && validKey;
    const viewer: BlueprintSettings = { saved: blueprint, disabled: action.busy || stale,
        change: writable ? layout => change({ blueprintData: withBranchLayout(blueprint, layout) }) : undefined };
    const branches = useBranches(viewer);
    const blueprintContent = <BlueprintWorkspace branches={branches} blocked={action.busy || stale} loaded={Boolean(result) && !stale} value={result?.data}
        configuration={blueprint.resultBlueprintPrograms} change={writable ? config => change({ blueprintData: { ...blueprint, resultBlueprintPrograms: config } }) : undefined} />;
    const datasetDraft = pipelineMode && !stale && base && validKey && (prepared || edited) ? {
        primaryKey, revision: base.revision,
        ...(prepared ? { run: prepared.run } : {}),
        ...(edited ? { rows: edited } : {}),
    } : undefined;
    const pendingResult = Boolean(datasetDraft || edited);
    useEffect(() => { onBusy(action.busy); }, [action.busy, onBusy]);
    useEffect(() => { onDirty(pendingResult); }, [pendingResult, onDirty]);

    const definitions = model.inputParams || [];
    const params = resolveAccessParameters(definitions, overrides, browserParameterEnvironment());
    const runNow = () => {
        if (!prepare()) return;
        void action.run(async (): Promise<AccessRun> => {
            const params = resolveAccessParameters(definitions, overrides, browserParameterEnvironment());
            const next = writable ? await runAccessDraft(model, params) : { result: await executeAccess(model.accessCode, params) };
            if (readToken() !== actor) throw Error('登录身份已变化，请重新运行');
            return next;
        }, response => {
            setRun({ key, response });
            setEditing(false);
            onSample(response.result);
        });
    };
    const saveNow = () => {
        if (!prepare()) return;
        if (edited && (!datasetDraft || !hasUniqueKeys(edited, primaryKey))) {
            action.setError(stale ? '配置已改变，请撤销数据修改后重新运行' : '每行需要唯一且非空的主键');
            return;
        }
        void action.run(() => save(datasetDraft), saved => {
            if (!saved) return;
            setEdits(undefined);
            setEditing(false);
            if (datasetDraft) {
                setRun(undefined);
                stored.reload();
            }
        });
    };
    const output = (blueprint.pipeline as PipelineDocument | undefined);
    const nodes = output?.nodes;
    const finalNode = Array.isArray(nodes) ? nodes.find(node => node?.id === output?.outputNode) ?? nodes.at(-1) : undefined;
    const fieldChoices = namesOf(sourceRows).map(name => ({ value: name, label: name }));
    const detectedFields = Array.isArray(result?.rawData) && result.rawData.length && !model.outputFields?.length
        ? namesOf(result.rawData as DataRecord[]) : [];

    return <section className="access-workspace-panel access-workspace-result" aria-label="结果">
        <div className="section-heading access-workspace-actions">
            <div>
                <h2>结果</h2>
                <p role="status" className="muted">
                    {stale ? '配置已变化，运行后更新结果' : datasetDraft ? '待保存的结果' : currentRun
                        ? '本次运行结果' : snapshot ? '已保存 · ' + new Date(snapshot.refreshedAt).toLocaleString('zh-CN') : '运行后查看数据'}
                </p>
            </div>
            <div className="access-actions">
                {writable && <Button size="sm" variant="ghost" disabled={action.busy || Boolean(edited)}
                    onClick={() => setSettingsOpen(true)}>字段设置</Button>}
                {writable && pipelineMode && base && !stale && <Button size="sm" disabled={action.busy}
                    onClick={() => {
                        if (!validKey) setSettingsOpen(true);
                        else if (editing && edited) { setEdits(undefined); setEditing(false); }
                        else setEditing(!editing);
                    }}>{editing ? (edited ? '撤销未保存修改' : '完成编辑') : '编辑数据'}</Button>}
                <Button size="sm" disabled={action.busy || Boolean(edited) || !writable && !model.id}
                    onClick={runNow}><Play size={14} />运行</Button>
                {writable && <Button size="sm" variant="primary" disabled={action.busy || Boolean(edited && stale)
                    || Boolean(model.id && !configDirty && !pendingInput && !datasetDraft)}
                    onClick={saveNow}><Save size={14} />保存</Button>}
            </div>
        </div>
        {edited && stale && <Button size="sm" variant="ghost" onClick={() => { setEdits(undefined); setEditing(false); }}>撤销未保存修改</Button>}
        {definitions.length > 0 && <details className="access-source-options"><summary>运行参数</summary>
            <RunParameterFields definitions={definitions} params={params} overrides={overrides} disabled={action.busy || Boolean(edited)}
                change={(name, value) => setOverrides(before => ({ ...before, [name]: value }))}
                reset={name => setOverrides(before => Object.fromEntries(Object.entries(before).filter(([key]) => key !== name)))} />
        </details>}
        {(action.error || stored.error) && <p role="alert" className="form-error">{action.error || stored.error}
            {!action.error && stored.error && <Button size="sm" onClick={stored.reload}>重新读取</Button>}</p>}
        {currentRun?.editingError && <p role="status" className="muted">{currentRun.editingError}</p>}
        {prepared && !validKey && <p className="muted">在字段设置里选择唯一主键，即可编辑并保存这份结果。</p>}
        {(action.busy || stored.loading) && <Spinner showLabel label={action.busy ? '正在处理结果' : '读取已保存结果'} />}
        {renderEditor ? <DatasetView rows={rows} sourceRows={sourceRows} primaryKey={primaryKey} blueprintContent={blueprintContent}
            origins={datasetOrigins(output, finalNode, model.outputFields || [])} disabled={action.busy}
            change={next => {
                if (!hasUniqueKeys(next.filter(row => row[primaryKey] != null && row[primaryKey] !== ''), primaryKey)) {
                    action.setError('主键不能重复，且必须是文字或数值');
                    return;
                }
                setEdits(sameValue(next, base?.rows) ? undefined : { key, rows: next });
                action.setError('');
            }} /> : result || showBlueprint || hasBlueprint ? <ResultView result={result ?? undefined} details={writable} blueprint={viewer} blueprintContent={blueprintContent} />
            : !action.busy && !stored.loading && <EmptyState title="待运行" description="配置来源后运行，结果会显示在这里。"
                action={<Button size="sm" onClick={() => setShowBlueprint(true)}>数据蓝图</Button>} />}
        {settingsOpen && <Dialog open onOpenChange={setSettingsOpen}>
            <DialogContent title="字段设置" description="选择要返回的字段和数据结构。" className="access-wide-dialog access-field-settings">
                {pipelineMode && base && <FieldRow label="结果主键" hint="主键识别同一条记录，用于保留人工修改。">
                    <Select label="结果主键" value={primaryKey || undefined} placeholder="选择唯一字段" disabled={action.busy || Boolean(snapshot)}
                        options={fieldChoices.map(field => ({ ...field, disabled: !hasUniqueKeys(sourceRows, field.value) }))}
                        onValueChange={setSelectedKey} />
                </FieldRow>}
                <ResultTypeField value={model.resultType} change={resultType => change({ resultType })} disabled={action.busy} />
                {fieldSample}
                {Boolean(detectedFields.length) && <div className="access-column-picks" aria-label="运行结果字段">
                    <Button size="sm" disabled={action.busy} onClick={() => change({
                        outputFields: detectedFields.map(name => ({ name, type: 'varchar' })),
                    })}>使用运行结果的字段</Button>
                </div>}
                <OutputFields fields={model.outputFields || []} change={outputFields => change({ outputFields })} disabled={action.busy} />
                <OutputStructure blueprint={blueprint} change={blueprintData => change({ blueprintData })}
                    fields={(model.outputFields || []).map(field => field.alias || field.name)} disabled={action.busy} />
            </DialogContent>
        </Dialog>}
    </section>;
}
