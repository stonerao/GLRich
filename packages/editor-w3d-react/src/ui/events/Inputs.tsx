import { Button, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { asRecord, type AvailableVariable, type Config, type W3DProject } from '../../core/index.js';
import { conditionChoices, conditionSourcePatch, conditionSources, createConditionReference } from './references.js';

export function ConditionInputs({ value, project, variables, onChange }: { value: unknown; project: W3DProject; variables?: AvailableVariable[]; onChange(value: Config[]): void }) {
    const inputs = (Array.isArray(value) ? value : []).map(asRecord);
    const choices = conditionChoices(project, variables);
    return <section aria-label="条件数据引用">
        {inputs.map((input, index) => {
            const prefix = `引用 ${index + 1} `, source = String(input.source || 'variable');
            const update = (patch: Config) => onChange(inputs.map((row, rowIndex) => rowIndex === index ? { ...row, ...patch } : row));
            const text = (key: string, label: string, multiline = false) => <FieldRow label={label}>{multiline
                ? <Textarea aria-label={prefix + label} spellCheck={false} value={String(input[key] ?? '')} rows={4} onChange={event => update({ [key]: event.target.value })} />
                : <Input aria-label={prefix + label} value={String(input[key] ?? '')} onChange={event => update({ [key]: event.target.value })} />}</FieldRow>;
            const select = (key: string, label: string, options: { value: string; label: string }[]) => {
                const selected = String(input[key] || '');
                const available = selected && !options.some(option => option.value === selected) ? [...options, { value: selected, label: selected }] : options;
                return <FieldRow label={label}><Select label={prefix + label} value={selected} options={available} onValueChange={selected => update({ [key]: selected })} /></FieldRow>;
            };
            return <div className="w3dr-event-parameter" key={String(input.id || index)}>
                {text('alias', '引用名')}
                <FieldRow label="数据来源"><Select label={prefix + '数据来源'} value={source} options={conditionSources} onValueChange={source => update(conditionSourcePatch(input, source, project, variables))} /></FieldRow>
                {source === 'variable' && select('variableName', '变量', choices.variables)}
                {['localStorage', 'sessionStorage'].includes(source) && text('key', '存储键名')}
                {source === 'eventArg' && <FieldRow label="参数索引"><Input aria-label={prefix + '参数索引'} type="number" min={0} step={1} value={String(input.argIndex ?? 0)} onChange={event => update({ argIndex: Number(event.target.value) })} /></FieldRow>}
                {['componentConfig', 'componentInstance'].includes(source) && <FieldRow label="组件"><Select label={prefix + '组件'} value={String(input.componentId || '__current__')} options={[{ value: '__current__', label: '当前组件' }, ...project.components.map(component => ({ value: component.id, label: component.name }))]} onValueChange={id => update({ componentId: id === '__current__' ? '' : id })} /></FieldRow>}
                {source === 'publicSource' && select('publicSourceId', '公共接口', choices.publicSources)}
                {source === 'static' ? text('value', '常量', true) : source === 'code' ? text('code', '取值脚本', true) : text('path', '字段路径')}
                <Button size="sm" onClick={() => onChange(inputs.filter((_, row) => row !== index))}>删除引用 {index + 1}</Button>
            </div>;
        })}
        <Button size="sm" onClick={() => onChange([...inputs, createConditionReference(inputs, project, variables)])}>添加数据引用</Button>
    </section>;
}
