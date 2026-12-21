import { useState } from 'react';
import { Button, FieldRow, Select, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import type { AccessDefinition } from '../../../../api/data-access';
import { previewPipelineNode, type PipelineNodeResult } from '../../../../api/access-dataset';
import { useAction } from '../../useResource';
import { ResultView } from '../Results';
import { responseCandidates, type ResponseCandidate } from '../structure/response';
import type { PipelineDocument, PipelineNode } from './types';

export function SourceSamplePicker({ sample, disabled, apply }: {
    sample: unknown; disabled?: boolean; apply: (candidate: ResponseCandidate) => void;
}) {
    if (sample == null) return null;
    const candidates = responseCandidates(sample).filter(candidate => candidate.kind !== 'value');
    if (!candidates.length) return null;
    return <FieldRow label="从样本选择记录路径">
        <Select label="从样本选择记录路径" value="" placeholder="选择路径并读取字段" disabled={disabled}
            options={candidates.map(candidate => ({
                value: 'path:' + candidate.path,
                label: (candidate.path || '响应根') + ' · ' + candidate.count + ' 条'
            }))}
            onValueChange={value => {
                const candidate = candidates.find(item => 'path:' + item.path === value);
                if (candidate) apply(candidate);
            }} />
    </FieldRow>;
}

export function sampledFields(node: PipelineNode, candidate: ResponseCandidate) {
    return candidate.fields.map(field => node.outputFields?.find(existing => existing.name === field.name) || field);
}

export function NodePreview({ model, document, node, disabled, change }: {
    model: AccessDefinition; document: PipelineDocument; node: PipelineNode;
    disabled?: boolean; change: (patch: Partial<PipelineNode>) => void;
}) {
    const [preview, setPreview] = useState<{ key: string; result: PipelineNodeResult }>();
    const action = useAction();
    const key = JSON.stringify([model.id, model.inputParams, document, node.id]);
    const result = preview?.key === key ? preview.result : null;
    const label = (id: string) => document.nodes.find(item => item.id === id)?.label || id;
    const summarize = (total: number) => total > 50 ? total + ' 行，预览前 50 行' : total + ' 行';
    return <section className="access-section access-node-preview">
        <div className="section-heading">
            <h3>节点预览</h3>
            <Button size="sm" disabled={disabled || action.busy}
                onClick={() => void action.run(() => previewPipelineNode(model, node.id, {}), result => setPreview({ key, result }))}>
                {action.busy ? '正在运行…' : '运行此节点'}
            </Button>
        </div>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
        {result && <>
            {node.type === 'source' && node.sourceType === 'http' && node.httpConfig && <SourceSamplePicker sample={result.sample} disabled={disabled}
                apply={candidate => {
                    if (node.httpConfig) change({
                        httpConfig: { ...node.httpConfig, responsePath: candidate.path },
                        outputFields: sampledFields(node, candidate)
                    });
                }} />}
            {result.join && <div className="access-join-summary" role="status">
                <span>左侧未匹配 {result.join.unmatchedLeft}</span>
                <span>右侧未匹配 {result.join.unmatchedRight}</span>
                <span>一对多或多对一匹配 {result.join.multipleMatches}</span>
                {result.join.conflictingFields.length > 0 && <span>同名字段冲突 {result.join.conflictingFields.join('、')}</span>}
            </div>}
            <Tabs defaultValue="output">
                <TabsList aria-label="管道节点数据">
                    <TabsTrigger value="output">输出</TabsTrigger>
                    {result.inputs.map((input, i) => <TabsTrigger key={i} value={'input-' + i}>{label(input.nodeId)}</TabsTrigger>)}
                    {result.sample !== undefined && <TabsTrigger value="sample">原始 JSON</TabsTrigger>}
                </TabsList>
                <TabsContent value="output">
                    <p className="muted">{summarize(result.total)}</p>
                    <ResultView result={{ data: result.rows }} />
                </TabsContent>
                {result.inputs.map((input, i) => <TabsContent key={i} value={'input-' + i}>
                    <p className="muted">{summarize(input.total)}</p>
                    <ResultView result={{ data: input.rows }} />
                </TabsContent>)}
                {result.sample !== undefined && <TabsContent value="sample">
                    <pre className="access-dataset-json-preview">{JSON.stringify(result.sample, null, 2)}</pre>
                </TabsContent>}
            </Tabs>
        </>}
    </section>;
}
