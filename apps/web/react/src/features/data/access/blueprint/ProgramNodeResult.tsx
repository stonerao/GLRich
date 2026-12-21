import { useMemo } from 'react';
import { Dialog, DialogContent, Spinner } from '@w3d/ui';
import type { DataBlueprint, DataBlueprintNode } from '@w3d/contracts/schemas';
import { previewDataBlueprint, type ProgramPreview } from '../../../../api/access-dataset';
import { useResource } from '../../useResource';
import { formats, sourcePorts } from './program';

export type NodePreviewSource = { value: unknown; loaded: boolean; enabled: boolean };
type Props = { node: DataBlueprintNode; program: DataBlueprint; source: NodePreviewSource; cached?: ProgramPreview };

function nodeGraph(program: DataBlueprint, id: string) {
    const byId = new Map(program.nodes.map(node => [node.id, node])), dependencies = new Set<string>();
    let needsSample = false;
    function visit(id: string) {
        if (dependencies.has(id)) return;
        const node = byId.get(id);
        if (!node) return;
        dependencies.add(id);
        if (node.kind === 'collect' && node.format === 'records') needsSample = true;
        for (const { source } of sourcePorts(node)) {
            if (source.kind === 'node') visit(source.id);
            if (source.kind === 'field') needsSample = true;
        }
    }
    visit(id);
    const nodes = program.nodes.filter(node => dependencies.has(node.id));
    return { program: { ...program, nodes, output: id }, needsSample };
}

export function ProgramNodeResult({ node, program, source, cached }: Props) {
    const graph = useMemo(() => nodeGraph(program, node.id), [program, node.id]);
    const owner = useMemo(() => ({ value: source.loaded ? source.value : undefined }), [source.loaded, source.value]);
    const requiresRun = graph.needsSample && !source.loaded;
    const existing = cached && Object.hasOwn(cached.values, node.id) ? cached : undefined;
    const result = useResource(JSON.stringify(graph.program), signal => previewDataBlueprint(graph.program, owner.value, signal),
        source.enabled && !requiresRun && !existing, owner);
    const preview = existing ?? result.data;
    return <section className="result-blueprint-node-preview" aria-label="节点结果">
        {result.loading ? <Spinner showLabel label="正在计算节点结果" /> :
            result.error ? <p role="alert" className="form-error">{result.error}</p> :
                preview ? <>
                    {preview.warnings[node.id] && <p role="status" className="muted">{preview.warnings[node.id]}</p>}
                    {Boolean(preview.inputs[node.id]?.length) && <details>
                        <summary>输入样例</summary><pre className="access-result-json" tabIndex={0}>{JSON.stringify(preview.inputs[node.id], null, 2)}</pre>
                    </details>}
                    <pre className="access-result-json" aria-label="节点预览输出" tabIndex={0}>{JSON.stringify(preview.values[node.id], null, 2)}</pre>
                </> : <p className="muted">{requiresRun ? '运行数据集后查看节点结果' : '暂无节点结果'}</p>}
    </section>;
}

export function ProgramResultDialog({ close, ...props }: Props & { close: () => void }) {
    const { node } = props;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title={node.kind === 'collect' ? '汇总结果' : '节点结果'} description={node.name} className="result-blueprint-details">
            {node.kind === 'collect' && <p className="muted">输出格式 · {formats[node.format]}</p>}
            <ProgramNodeResult {...props} />
        </DialogContent>
    </Dialog>;
}
