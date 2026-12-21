import { Checkbox, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { availableVariables, type AvailableVariable, type Config, type W3DComponent, type W3DProject } from '../../core/index.js';
import { interactionEvents, type EventNode } from './graph.js';
import { ConditionInputs } from './Inputs.js';
import { EventMethod, type PickEventTarget } from './Method.js';
import { conditionModePatch, conditionOperators } from './references.js';
import { EventTargets } from './Targets.js';
import { EventFieldInsertion } from './FieldInsertion.js';
import { eventChoices } from './eventChoices.js';
import type { W3DRuntime } from '../../runtime/scene.js';

export function EventNodeFields({ node, component, project, variables: candidates, runtime, pickTarget, update }: { node: EventNode; component: W3DComponent; project: W3DProject; variables?: AvailableVariable[]; runtime: W3DRuntime | null; pickTarget: PickEventTarget; update(patch: Config): void }) {
    const data = node.data;
    const text = (key: string, label: string, multiline = false) => <FieldRow label={label}>{multiline
        ? <Textarea aria-label={label} spellCheck={false} rows={6} value={String(data[key] ?? '')} onChange={event => update({ [key]: event.target.value })} />
        : <Input aria-label={label} disabled={node.type === 'root' && key === 'label'} value={String(data[key] ?? '')} onChange={event => update({ [key]: event.target.value })} />}</FieldRow>;
    const select = (key: string, label: string, options: { value: string; label: string }[], fallback = '') => {
        const value = String(data[key] || fallback);
        const choices = value && !options.some(option => option.value === value) ? [...options, { value, label: value }] : options;
        return <FieldRow label={label}><Select label={label} value={value} options={choices} onValueChange={value => update(key === 'conditionMode' ? conditionModePatch(data, value) : { [key]: value })} /></FieldRow>;
    };
    const variables = candidates ?? availableVariables(project);
    return <div className="w3dr-event-fields">
        {text('label', '节点名称')}
        {node.type === 'trigger' && <>
            {select('eventType', '事件类型', eventChoices(component.type))}
            <label><Checkbox aria-label="启用事件" checked={data.enabled !== false} onCheckedChange={enabled => update({ enabled: enabled === true })} /> 启用事件</label>
            {component.type === 'ModelLoader' && interactionEvents.includes(String(data.eventType)) && <EventTargets component={component} runtime={runtime} value={data.targetFilter} onChange={targetFilter => update({ targetFilter })} onPick={() => pickTarget()} />}
        </>}
        {node.type === 'method' && <EventMethod data={data} project={project} runtime={runtime} update={update} pickTarget={pickTarget} />}
        {node.type === 'variable' && <>{select('variableName', '变量', variables.map(variable => ({ value: variable.name, label: variable.name + (variable.bindingScope === 'page' ? '（页面变量）' : '') })))}<EventFieldInsertion label="变量值事件字段" onInsert={valueExpression => update({ valueExpression })} />{text('valueExpression', '值表达式', true)}<p>可使用 eventData、current、modelTarget、meshName、nodePath、variables。</p></>}
        {node.type === 'condition' && <>
            <ConditionInputs value={data.conditionInputs} project={project} variables={variables} onChange={conditionInputs => update({ conditionInputs })} />
            {select('conditionMode', '判断方式', [{ value: 'expression', label: '表达式' }, { value: 'compare', label: '比较' }, { value: 'code', label: '脚本' }], 'expression')}
            {data.conditionMode === 'code' ? text('conditionCode', '判断脚本', true) : data.conditionMode === 'compare' ? <>
                {text('leftExpression', '左侧表达式')}
                {select('operator', '运算', conditionOperators, 'eq')}
                {text('rightExpression', '右侧表达式')}
            </> : text('expression', '判断表达式', true)}
        </>}
        {node.type === 'code' && text('code', '执行脚本', true)}
    </div>;
}
