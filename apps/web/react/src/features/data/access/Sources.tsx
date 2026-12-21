import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { Button, CommitTextField, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import type { AccessDefinition, DbSource, FileSource } from '../../../api/data-access';
import { AccessDefinitionFields } from './Definition';
import { FieldInput } from './flow/Fields';
import { ParametersEditor } from './parameters/Editor';
import { effectiveAccessMode, patchNode, readPipeline, removeNodes, updateNodes } from './pipeline/document';
import { PipelineEditor } from './pipeline/Editor';
import { NodePreview } from './pipeline/NodePreview';
import { SourceFields } from './pipeline/SourceFields';
import type { PipelineDocument, PipelineNode } from './pipeline/types';
import { addWorkspaceSource, quickMerge, quickOperation } from './pipeline/workspace';

function sourceTitle(node: PipelineNode, index: number) {
    return node.label || '来源 ' + (index + 1);
}

function MatchingField({ label, source, value, change, disabled }: {
    label: string; source: PipelineNode; value?: string; change: (value: string) => void; disabled: boolean;
}) {
    const prefix = source.id + '.';
    return <FieldRow label={label}>
        <FieldInput label={label} value={value?.startsWith(prefix) ? value.slice(prefix.length) : value}
            options={(source.outputFields || []).map(field => field.alias || field.name)} disabled={disabled}
            change={value => change(value.trim() && (value.startsWith(prefix) ? value.trim() : prefix + value.trim()))} />
    </FieldRow>;
}

export function AccessSources({ model, databases, files, change, disabled, sourceSample }: {
    model: AccessDefinition; databases: DbSource[]; files: FileSource[];
    change: (value: Partial<AccessDefinition>) => void; disabled: boolean; sourceSample?: ReactNode;
}) {
    const [selected, setSelected] = useState('');
    const [pipelineOpen, setPipelineOpen] = useState(false);
    const mode = effectiveAccessMode(model);
    const blueprint = model.blueprintData || {};
    let document: PipelineDocument | null = null;
    let invalid = '';
    if (mode === 'pipeline') {
        try { document = readPipeline(blueprint.pipeline); }
        catch (error) { invalid = error instanceof Error ? error.message : '管道配置无效'; }
    }
    const sources = document?.nodes.filter(node => node.type === 'source') ?? [];
    const operation = document ? quickOperation(document) : null;
    const legacy = mode === 'pipeline' && !blueprint.pipeline && Boolean(blueprint.pipelineDesigner);
    const needsCanvas = mode === 'pipeline' && (operation === null || legacy);
    const active = selected || sources[0]?.id;
    const commit = (pipeline: PipelineDocument) => change({ blueprintData: { ...blueprint, pipeline } });
    const add = () => {
        if (legacy) {
            setPipelineOpen(true);
            return;
        }
        const { patch, selected } = addWorkspaceSource(model, document);
        change(patch);
        setSelected(selected);
    };
    const remove = (nodeId: string) => {
        if (!document) return;
        const remaining = removeNodes(document, [nodeId]);
        if (sources.length === 2 && operation) {
            const single = remaining.nodes.find(node => node.type === 'source')!;
            commit({ ...removeNodes(remaining, [operation.id]), outputNode: single.id });
        } else if (operation?.type === 'union') {
            commit(updateNodes(remaining, remaining.nodes));
        }
        setSelected(sources.find(node => node.id !== nodeId)?.id ?? '');
    };
    const match = (field: 'leftField' | 'rightField', value: string) => {
        if (!document || operation?.type !== 'join') return;
        commit(patchNode(document, operation.id, { conditions: [{ operator: '=', ...operation.conditions?.[0], [field]: value }] }));
    };
    const left = sources.find(node => node.id === operation?.left), right = sources.find(node => node.id === operation?.right);
    return <div className="access-workspace-input">
        <section className="access-workspace-panel" aria-label="数据来源">
            <div className="section-heading">
                <h2>来源</h2>
                {mode !== 'sql' && <Button size="sm" disabled={disabled || Boolean(invalid)}
                    onClick={add}><Plus size={14} />添加来源</Button>}
            </div>
            {mode !== 'pipeline' ? <>
                <AccessDefinitionFields model={model} databases={databases} files={files} disabled={disabled} change={change} />
                {sourceSample}
            </> : <>
                {invalid && <p role="alert" className="form-error">{invalid}</p>}
                {!invalid && !sources.length && <p className="muted">添加 HTTP、Webhook、数据库或文件来源。</p>}
                <div className="access-workspace-sources">
                    {document && sources.map((node, index) => <div className="access-workspace-source" key={node.id}>
                        <Button variant="ghost" className="access-workspace-source-toggle" aria-expanded={active === node.id}
                            onClick={() => setSelected(active === node.id ? 'closed' : node.id)}>
                            <span>{sourceTitle(node, index)}</span>
                            <small>{node.sourceType === 'webhook' ? 'Webhook 接收' : node.sourceType === 'http' ? 'HTTP 请求' : node.tableName || '数据表'}</small>
                        </Button>
                        {active === node.id && <div className="access-workspace-source-body">
                            <FieldRow label="来源名称"><CommitTextField label="来源名称" value={node.label}
                                disabled={disabled} placeholder={sourceTitle(node, index)}
                                onValueCommit={label => commit(patchNode(document, node.id, { label }))} /></FieldRow>
                            <SourceFields compact accessId={model.id} node={node} databases={databases} files={files} disabled={disabled}
                                change={patch => commit(patchNode(document, node.id, patch))} />
                            {node.sourceType === 'http' && <details className="access-source-options"><summary>响应样本</summary>
                                <NodePreview model={model} document={document} node={node} disabled={disabled}
                                    change={patch => commit(patchNode(document, node.id, patch))} />
                            </details>}
                            {!disabled && operation && sources.length > 1 && <Button size="sm" variant="ghost"
                                onClick={() => remove(node.id)}>移除此来源</Button>}
                        </div>}
                    </div>)}
                </div>
                {sources.length === 1 && !needsCanvas && <Button size="sm" variant="ghost"
                    onClick={() => setPipelineOpen(true)}>编辑处理步骤</Button>}
            </>}
            <details className="access-source-options access-source-parameters"><summary>输入参数{model.inputParams?.length ? ' · ' + model.inputParams.length : ''}</summary>
                <ParametersEditor asList parameters={model.inputParams || []} disabled={disabled}
                    change={inputParams => change({ inputParams })} />
            </details>
        </section>
        {mode === 'pipeline' && (sources.length > 1 || needsCanvas) && <section className="access-workspace-panel" aria-label="合并方式">
            <div className="section-heading">
                <h2>合并方式</h2>
                <Button size="sm" variant="ghost" onClick={() => setPipelineOpen(true)}>编辑管道</Button>
            </div>
            {needsCanvas ? <p className="muted">使用管道设置多步处理和最终输出。</p> : document && operation && <>
                <FieldRow label="方式"><Select label="合并方式" value={operation.type} disabled={disabled}
                    options={[{ value: 'union', label: '追加行' }, { value: 'join', label: '按字段关联', disabled: sources.length !== 2 }]}
                    onValueChange={value => commit(quickMerge(document, value === 'join' ? 'join' : 'union', model))} /></FieldRow>
                {operation.type === 'join' && left && right && <>
                    <MatchingField label={sourceTitle(left, sources.indexOf(left)) + '的匹配字段'} source={left}
                        value={operation.conditions?.[0]?.leftField} change={value => match('leftField', value)} disabled={disabled} />
                    <MatchingField label={sourceTitle(right, sources.indexOf(right)) + '的匹配字段'} source={right}
                        value={operation.conditions?.[0]?.rightField} change={value => match('rightField', value)} disabled={disabled} />
                </>}
                {operation.type === 'union' && <p className="muted">{operation.alignFields ? '按同名字段对齐后追加。' : '保留各来源的独立字段。'}</p>}
            </>}
        </section>}
        {pipelineOpen && <Dialog open onOpenChange={setPipelineOpen}>
            <DialogContent title="数据管道" description="连接来源和实际处理步骤。" className="pipeline-editor-dialog">
                <PipelineEditor model={model} databases={databases} files={files} disabled={disabled}
                    change={blueprintData => change({ blueprintData })} />
            </DialogContent>
        </Dialog>}
    </div>;
}
