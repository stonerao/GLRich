import { dataBlueprintSourceSchema, type DataBlueprint, type DataBlueprintNode, type DataBlueprintSource } from '@w3d/contracts/schemas';
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import { Button, Checkbox, CommitTextField, Dialog, DialogContent, FieldRow, IconButton, NumericField, Select } from '@w3d/ui';
import { ArrowDown, ArrowUp, Eye, Settings2, X } from 'lucide-react';
import { memo, useEffect, useState } from 'react';
import { JsonDraft } from '../JsonDraft';
import { formats, listOperations, nodeKinds, operators, optionsOf, sourceName } from './program';
import type { ProgramPreview } from '../../../../api/access-dataset';
import { valueLabel } from './branches';
import { ProgramNodeResult, type NodePreviewSource } from './ProgramNodeResult';

export type ProgramFlowNode = Node<{
    node: DataBlueprintNode;
    selectedOutput: boolean;
    disabled?: boolean;
    preview?: ProgramPreview;
    edit: (id: string) => void;
    inspect: (id: string) => void;
}, 'program'>;

const PortCard = memo(function PortCard({ id, data }: Pick<NodeProps<ProgramFlowNode>, 'id' | 'data'>) {
    const { node, preview, disabled, edit, inspect } = data;
    const updateInternals = useUpdateNodeInternals();
    useEffect(() => { updateInternals(id); }, [id, node, updateInternals]);
    const value = preview && Object.hasOwn(preview.values, id) ? preview.values[id] : node.kind === 'constant' ? node.value : undefined;
    const summary = typeof value === 'string' && value.length > 80 ? value.slice(0, 80) + '…' : valueLabel(value);
    const ports = node.kind === 'collect' ? [
        ...node.inputs.map((input, i) => ({ id: String(i), label: input.alias })),
        ...((node.format !== 'value' || !node.inputs.length) ? [{ id: 'add', label: '接入字段' }] : []),
    ] : node.kind === 'math' ? [{ id: 'left', label: '左值' }, { id: 'right', label: '右值' }]
        : node.kind === 'condition' ? [
            { id: 'input', label: node.mode === 'when' ? '判断值' : '输入值' },
            ...(node.mode === 'when' ? [{ id: 'yes', label: '为真时' }] : []),
            { id: 'no', label: node.mode === 'when' ? '为假时' : '默认值' },
        ] : node.kind === 'convert' || node.kind === 'list' ? [{ id: 'input', label: '输入值' }] : [];
    return <article className="result-blueprint-card nopan" aria-label={node.name}>
        <header className="result-blueprint-drag-handle">
            <strong title={node.name}>{node.name}</strong>
            {node.kind === 'collect' && <IconButton className="nodrag" label={'查看汇总结果 ' + node.name} size="sm" variant="ghost"
                onClick={() => inspect(id)}><Eye size={15} /></IconButton>}
            <IconButton className="nodrag result-blueprint-node-menu" label={'配置节点 ' + node.name} size="sm" variant="ghost" onClick={() => edit(id)}><Settings2 size={15} /></IconButton>
        </header>
        <span className="result-blueprint-summary">{node.kind === 'collect' ? formats[node.format] : nodeKinds[node.kind]}{data.selectedOutput ? ' · 输出节点' : ''}</span>
        {ports.map(port => <div className="result-blueprint-program-input" key={port.id}>
            <Handle id={port.id} type="target" position={Position.Left} isConnectable={!disabled} isConnectableStart={false} aria-label={port.label} />
            <span title={port.label}>{port.label}</span>
        </div>)}
        <p className="result-blueprint-summary" title={preview?.warnings[id]}>{preview?.warnings[id] || (value === undefined ? '等待预览' : summary)}</p>
        <Handle id="out" type="source" position={Position.Right} isConnectable={!disabled} isConnectableEnd={false} />
    </article>;
});

export function ProgramNodeView({ id, data }: NodeProps<ProgramFlowNode>) {
    return <PortCard id={id} data={data} />;
}

type JsonValue = Extract<DataBlueprintNode, { kind: 'constant' }>['value'];
const kinds = { number: '数字', string: '文本', boolean: '布尔值', null: '空值', object: '对象', array: '数组' };
const defaults = { number: 0, string: '', boolean: false, null: null, object: {}, array: [] } as const;

function ConstantValue({ value, disabled, change }: { value: JsonValue; disabled?: boolean; change: (value: JsonValue) => void }) {
    const kind = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value as keyof typeof kinds;
    return <>
        <FieldRow label="常量类型"><Select label="常量类型" value={kind} options={optionsOf(kinds)} disabled={disabled}
            onValueChange={type => change(defaults[type as keyof typeof defaults] as JsonValue)} /></FieldRow>
        {typeof value === 'number' && <FieldRow label="常量值"><NumericField aria-label="常量值" step="any" value={value} disabled={disabled} onValueCommit={next => change(next ?? 0)} /></FieldRow>}
        {typeof value === 'string' && <FieldRow label="常量值"><CommitTextField label="常量值" value={value} disabled={disabled} onValueCommit={change} /></FieldRow>}
        {typeof value === 'boolean' && <Checkbox aria-label="常量值" checked={value} disabled={disabled} onCheckedChange={checked => change(checked === true)} />}
        {value !== null && typeof value === 'object' && <JsonDraft key={kind} shape={Array.isArray(value) ? 'array' : 'object'} label="常量值 JSON"
            value={value} change={next => {
                const parsed = dataBlueprintSourceSchema.safeParse({ kind: 'literal', value: next });
                if (!parsed.success || parsed.data.kind !== 'literal') throw Error('JSON 包含无效值');
                change(parsed.data.value);
            }} disabled={disabled} />}
    </>;
}

type ConversionNode = Extract<DataBlueprintNode, { kind: 'convert' }>;
type Preset = NonNullable<ConversionNode['preset']>;
const conversions: Record<Preset, { label: string; coefficients?: readonly [number, number] }> = {
    custom: { label: '自定义换算' },
    'm-to-km': { label: '米转千米', coefficients: [0.001, 0] },
    'km-to-m': { label: '千米转米', coefficients: [1000, 0] },
    's-to-ms': { label: '秒转毫秒', coefficients: [1000, 0] },
    'ms-to-s': { label: '毫秒转秒', coefficients: [0.001, 0] },
    'c-to-f': { label: '摄氏转华氏', coefficients: [1.8, 32] },
    'f-to-c': { label: '华氏转摄氏', coefficients: [5 / 9, -32 * 5 / 9] },
    'ratio-to-percent': { label: '比例转百分数', coefficients: [100, 0] },
};

function selectedPreset(node: ConversionNode) {
    const matches = Object.entries(conversions).filter(([, { coefficients }]) =>
        coefficients?.[0] === node.factor && coefficients[1] === node.offset);
    if (node.preset) return matches.some(([id]) => id === node.preset) ? node.preset : 'custom';
    return matches.length === 1 ? matches[0][0] : 'custom';
}

export function ProgramNodeSettings({ node, program, disabled, preview, source, close, apply, remove }: {
    node: DataBlueprintNode; program: DataBlueprint; disabled?: boolean; preview?: ProgramPreview; source: NodePreviewSource; close: () => void;
    apply: (node: DataBlueprintNode) => void; remove: () => void;
}) {
    const [error, setError] = useState('');
    const reference = (label: string, source: DataBlueprintSource | undefined, disconnect: () => void) => <FieldRow label={label}>
        {source ? <div className="access-actions"><code>{sourceName(source, program)}</code>
            <Button size="sm" disabled={disabled} onClick={disconnect}>断开</Button></div> : <span className="muted">通过连线设置</span>}
    </FieldRow>;
    const input = (label: string, value: DataBlueprintSource | undefined, setValue: (value?: DataBlueprintSource) => void) =>
        <FieldRow label={label}>{value && value.kind !== 'literal' ? <div className="access-actions">
            <code>{sourceName(value, program)}</code><Button size="sm" disabled={disabled} onClick={() => setValue()}>断开</Button>
        </div> : <NumericField aria-label={label} placeholder="输入数字或连接端口" value={typeof value?.value === 'number' ? value.value : null} nullable
            step="any" disabled={disabled} onValueCommit={next => setValue(next === null ? undefined : { kind: 'literal', value: next })} />}</FieldRow>;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title="处理节点设置" description={nodeKinds[node.kind]} className="result-blueprint-details">
            <FieldRow label="节点名称"><CommitTextField label="节点名称" value={node.name} maxLength={80} disabled={disabled}
                onValueCommit={name => { if (name.trim()) apply({ ...node, name: name.trim() }); }} /></FieldRow>
            {node.kind === 'constant' && <ConstantValue value={node.value} disabled={disabled} change={value => apply({ ...node, value })} />}
            {node.kind === 'math' && <>
                <FieldRow label="运算"><Select label="运算" value={node.operator} options={optionsOf(operators)} disabled={disabled}
                    onValueChange={operator => apply({ ...node, operator: operator as typeof node.operator })} /></FieldRow>
                {input('左值', node.left, left => apply({ ...node, left }))}
                {input('右值', node.right, right => apply({ ...node, right }))}
            </>}
            {node.kind === 'convert' && <>
                {input('输入值', node.input, value => apply({ ...node, input: value }))}
                <FieldRow label="换算预设"><Select label="换算预设" value={selectedPreset(node)} disabled={disabled}
                    options={Object.entries(conversions).map(([value, option]) => ({ value, label: option.label }))} onValueChange={value => {
                        const preset = value as Preset;
                        const [factor, offset] = conversions[preset].coefficients ?? [node.factor, node.offset];
                        apply({ ...node, preset, factor, offset });
                    }} /></FieldRow>
                <FieldRow label="倍率"><NumericField key={node.preset} aria-label="倍率" step="any" value={node.factor} disabled={disabled} onValueCommit={factor => apply({ ...node, preset: 'custom', factor: factor ?? 1 })} /></FieldRow>
                <FieldRow label="偏移量" hint="输出 = 输入 × 倍率 + 偏移量"><NumericField key={node.preset} aria-label="偏移量" step="any" value={node.offset} disabled={disabled} onValueCommit={offset => apply({ ...node, preset: 'custom', offset: offset ?? 0 })} /></FieldRow>
            </>}
            {(node.kind === 'math' || node.kind === 'convert') && <FieldRow label="保留小数位">
                <NumericField aria-label="保留小数位" nullable min={0} max={12} value={node.precision ?? null} disabled={disabled}
                    onValueCommit={precision => { if (precision !== null && !Number.isInteger(precision)) return false; apply({ ...node, precision: precision ?? undefined }); }} />
            </FieldRow>}
            {node.kind === 'list' && <>
                {reference('输入数组', node.input, () => apply({ ...node, input: undefined }))}
                <FieldRow label="处理方式"><Select label="数组处理方式" value={node.operation} options={optionsOf(listOperations)} disabled={disabled}
                    onValueChange={operation => apply({ ...node, operation: operation as typeof node.operation })} /></FieldRow>
                {node.operation !== 'count' && <FieldRow label="子字段路径" hint={'留空使用数组项本身。支持点号路径或 JSON 路径，例如 ["a.b"]。'}>
                    <CommitTextField label="子字段路径" value={node.path.length ? JSON.stringify(node.path) : ''} disabled={disabled} onValueCommit={text => {
                        try {
                            const path: unknown = text.trim().startsWith('[') ? JSON.parse(text) : text.trim().split('.').filter(Boolean);
                            if (!Array.isArray(path) || path.length > 64 || path.some(key => typeof key !== 'string' && !(Number.isSafeInteger(key) && key >= 0)))
                                throw Error('字段路径无效');
                            setError(''); apply({ ...node, path });
                        } catch { setError('字段路径无效'); }
                    }} />
                </FieldRow>}
                {node.operation === 'sort' && <FieldRow label="排序方向"><Select label="排序方向" value={node.order ?? 'asc'} options={optionsOf({ asc: '升序', desc: '降序' })}
                    disabled={disabled} onValueChange={order => apply({ ...node, order: order === 'desc' ? 'desc' : 'asc' })} /></FieldRow>}
                {node.operation === 'filter' && <>
                    <FieldRow label="筛选条件"><Select label="筛选条件" value={node.comparison ?? 'equal'} options={optionsOf({ equal: '等于', greater: '大于', less: '小于', contains: '包含文字' })}
                        disabled={disabled} onValueChange={comparison => apply({ ...node, comparison: comparison as typeof node.comparison, value: node.value ?? null })} /></FieldRow>
                    <ConstantValue value={node.value ?? null} disabled={disabled} change={value => apply({ ...node, value })} />
                </>}
            </>}
            {node.kind === 'condition' && <>
                <FieldRow label="条件类型"><Select label="条件类型" value={node.mode} options={optionsOf({ when: '布尔判断', fallback: '空值回退' })} disabled={disabled}
                    onValueChange={mode => apply({ ...node, mode: mode === 'fallback' ? 'fallback' : 'when', yes: mode === 'fallback' ? undefined : node.yes })} /></FieldRow>
                {reference(node.mode === 'when' ? '判断值' : '输入值', node.input, () => apply({ ...node, input: undefined }))}
                {node.mode === 'when' && reference('为真时', node.yes, () => apply({ ...node, yes: undefined }))}
                {reference(node.mode === 'when' ? '为假时' : '默认值', node.no, () => apply({ ...node, no: undefined }))}
            </>}
            {node.kind === 'collect' && <>
                <FieldRow label="输出格式"><Select label="输出格式" value={node.format} disabled={disabled}
                    options={optionsOf(formats).map(option => ({ ...option, disabled: option.value === 'value' && node.inputs.length > 1 }))}
                    onValueChange={format => apply({ ...node, format: format as typeof node.format })} /></FieldRow>
                {node.format === 'records' && <p className="muted">从示例行连接字段后，按相同路径处理列表中的每一行。</p>}
                <ProgramNodeResult node={node} program={program} cached={preview} source={source} />
                {node.inputs.map((binding, index) => {
                    const move = (step: number) => {
                        const inputs = [...node.inputs], next = index + step;
                        [inputs[index], inputs[next]] = [inputs[next], inputs[index]];
                        apply({ ...node, inputs });
                    };
                    const patch = (next: typeof binding) => apply({ ...node, inputs: node.inputs.map((item, i) => index === i ? next : item) });
                    return <div className="result-blueprint-binding" key={index}>
                        <span className="muted">{sourceName(binding.source, program)}</span>
                        <CommitTextField label={'字段别名 ' + (index + 1)} maxLength={160} value={binding.alias} disabled={disabled} onValueCommit={value => {
                            const alias = value.trim();
                            if (!alias || node.inputs.some((item, i) => i !== index && item.alias === alias)) {
                                setError('字段别名不能为空或重复'); return;
                            }
                            setError(''); patch({ ...binding, alias });
                        }} />
                        <IconButton label="上移输入" disabled={disabled || index === 0} size="sm" onClick={() => move(-1)}><ArrowUp size={14} /></IconButton>
                        <IconButton label="下移输入" disabled={disabled || index === node.inputs.length - 1} size="sm" onClick={() => move(1)}><ArrowDown size={14} /></IconButton>
                        <IconButton label="移除输入" disabled={disabled} size="sm" onClick={() => apply({ ...node, inputs: node.inputs.filter((_, i) => i !== index) })}><X size={14} /></IconButton>
                        {node.format === 'array' && <label><Checkbox checked={binding.spread ?? false} disabled={disabled}
                            onCheckedChange={state => patch({ ...binding, spread: state === true })} />展开数组</label>}
                    </div>;
                })}
            </>}
            {error && <p role="alert" className="form-error">{error}</p>}
            {node.kind !== 'collect' && <ProgramNodeResult node={node} program={program} cached={preview} source={source} />}
            <div className="dialog-actions"><Button variant="danger" size="sm" disabled={disabled} onClick={remove}>删除节点</Button><Button size="sm" onClick={close}>完成</Button></div>
        </DialogContent>
    </Dialog>;
}
