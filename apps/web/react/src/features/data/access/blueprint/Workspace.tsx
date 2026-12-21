import { useMemo, useState } from 'react';
import { Button, CommitTextField, Dialog, DialogContent, Select, Spinner } from '@w3d/ui';
import { dataBlueprintsSchema, type DataBlueprint, type DataBlueprintNode, type DataBlueprints } from '@w3d/contracts/schemas';
import { previewDataBlueprint } from '../../../../api/access-dataset';
import { useResource } from '../../useResource';
import { ResultBlueprint } from './Canvas';
import { pathLabel, type useBranches } from './branches';

export function BlueprintWorkspace({ branches, blocked, value, loaded, configuration, change, initialProgramId }: {
    branches: ReturnType<typeof useBranches>; blocked: boolean; value: unknown; loaded: boolean; configuration: unknown;
    change?: (programs: DataBlueprints) => void;
    initialProgramId?: string | null;
}) {
    const config = useMemo<DataBlueprints>(() => {
        const parsed = dataBlueprintsSchema.safeParse(configuration);
        return parsed.success ? parsed.data : { programs: [] };
    }, [configuration]);
    const [selected, setSelected] = useState(initialProgramId === null ? 'source' : initialProgramId);
    const [showOutput, setShowOutput] = useState(false);
    const [requested, setRequested] = useState<{ program: DataBlueprint; value: unknown }>();
    const disabled = blocked || !change;
    const program = config.programs.find(item => item.id === (selected ?? config.active ?? config.programs[0]?.id));
    const input = loaded ? value : undefined;
    const previewCurrent = Boolean(program && requested?.program === program && Object.is(requested.value, input));
    const preview = useResource(JSON.stringify(requested?.program) ?? '', signal => previewDataBlueprint(requested!.program, requested!.value, signal),
        previewCurrent, requested);
    const changeProgram = (next: DataBlueprint) => change?.({ ...config, programs: config.programs.map(item => item.id === next.id ? next : item) });
    const canCreate = !disabled && config.programs.length < 20;
    function createProgram(initial?: DataBlueprintNode) {
        if (!canCreate || !change) return;
        const id = crypto.randomUUID(), names = new Set(config.programs.map(item => item.name));
        let sequence = config.programs.length + 1;
        while (names.has('蓝图 ' + sequence)) sequence++;
        const name = '蓝图 ' + sequence;
        const next = { id, name, nodes: initial ? [initial] : [], output: initial?.id };
        change({ ...config, programs: [...config.programs, next] });
        setSelected(id);
    }
    function removeProgram() {
        if (!program) return;
        change?.({ ...config, programs: config.programs.filter(item => item.id !== program.id), active: config.active === program.id ? undefined : config.active });
        setSelected(undefined);
    }
    const isPublished = Boolean(program && config.active === program.id);
    return <>
        <div className="result-blueprint-program-actions">
            {config.programs.length > 0 && <Select label="选择数据蓝图" value={program?.id ?? 'source'}
                options={[{ value: 'source', label: '返回结果' }, ...config.programs.map(item => ({ value: item.id, label: item.name }))]}
                onValueChange={setSelected} />}
            {change && <Button size="sm" disabled={!canCreate} onClick={() => createProgram()}>添加蓝图</Button>}
            {config.defaultField && <><span className="muted">数据集默认输出 · {pathLabel(config.defaultField)}</span>
                {change && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change({ ...config, defaultField: undefined })}>
                    恢复原始输出
                </Button>}</>}
            {program && change && <>
                <CommitTextField label="蓝图名称" value={program.name} maxLength={80} disabled={disabled}
                    onValueCommit={name => { if (name.trim()) changeProgram({ ...program, name: name.trim() }); }} />
                <Button size="sm" variant="ghost" disabled={disabled} onClick={removeProgram}>删除蓝图</Button>
            </>}
        </div>
        {program && <div className="result-blueprint-program-actions">
            <Select label="蓝图输出节点" placeholder="选择输出节点" disabled={disabled || !program.nodes.length} value={program.output}
                options={program.nodes.map(node => ({ value: node.id, label: node.name }))} onValueChange={output => changeProgram({ ...program, output })} />
            <Button size="sm" disabled={disabled || !program.output || preview.loading && previewCurrent} onClick={() => {
                setRequested({ program, value: input }); setShowOutput(true);
            }}>预览蓝图</Button>
            {change && <Button size="sm" variant={isPublished ? 'ghost' : 'secondary'} disabled={disabled || (!isPublished && !program.output)}
                onClick={() => change({ ...config, active: isPublished ? undefined : program.id, defaultField: undefined })}>
                {isPublished ? '停用蓝图输出' : '设为数据集输出'}
            </Button>}
            {isPublished && <span className="muted">保存后用于数据集返回结果</span>}
        </div>}
        <ResultBlueprint {...branches} value={value} loaded={loaded} disabled={program ? disabled : blocked}
            program={program} changeProgram={change ? changeProgram : undefined} createProgram={canCreate ? createProgram : undefined}
            defaultField={config.defaultField} activeProgram={isPublished}
            publishField={change ? defaultField => change({ ...config, active: undefined, defaultField }) : undefined}
            publishProgramNode={change && program ? id => change({ ...config, active: program.id, defaultField: undefined,
                programs: config.programs.map(item => item.id === program.id ? { ...item, output: id } : item) }) : undefined}
            preview={previewCurrent ? preview.data ?? undefined : undefined} />
        {showOutput && <Dialog open onOpenChange={open => { if (!open) setShowOutput(false); }}>
            <DialogContent title="蓝图输出预览" description={program?.name} className="result-blueprint-details">
                {preview.loading ? <Spinner showLabel label="正在计算蓝图" /> : preview.error ? <p role="alert" className="form-error">{preview.error}</p>
                    : preview.data && <>
                        {Object.entries(preview.data.warnings).map(([id, message]) => <p role="status" className="muted" key={id}>
                            {program?.nodes.find(node => node.id === id)?.name} · {message}
                        </p>)}
                        <pre className="access-result-json" aria-label="蓝图最终输出" tabIndex={0}>{JSON.stringify(preview.data.output, null, 2)}</pre>
                    </>}
            </DialogContent>
        </Dialog>}
    </>;
}
