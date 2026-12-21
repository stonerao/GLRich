import { useEffect, useReducer } from 'react';
import { Button, Checkbox, FieldRow, Select } from '@w3d/ui';
import { flattenBimProperties, getBimPropertyValue, setBimPropertyValue } from '@w3d/model';
import { asRecord, authorVariables, type BimBinding, type BimElement, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { bimValueLabel, changeBimElement } from './data.js';
import { useAlarmState } from '../state.js';
import { alarmStatusLabel } from '../status.js';

export function BimAssociations({ element, disabled, session, runtime, change, run }: { element: BimElement; disabled: boolean; session: W3DSession; runtime: W3DRuntime | null; change(update: (binding: BimBinding) => BimBinding): void; run(action: () => string): void }) {
    const alarms = useAlarmState(runtime), [, refresh] = useReducer(value => value + 1, 0); useEffect(() => runtime?.variables.subscribe(() => refresh()), [runtime]);
    const project = session.getSnapshot().document, variables = runtime?.variables.list('project') || [], author = authorVariables(project), available = session.availableVariables(), names = [...new Set([...available.map(variable => variable.name), ...variables.map(variable => variable.ref.name), element.binding.variableName].filter(Boolean))], rows = flattenBimProperties(element.properties).slice(0, 80), rawRules = Array.isArray(project.alarmRules) ? project.alarmRules : asRecord(project.alarmRules).rules, rules = (Array.isArray(rawRules) ? rawRules : []).map(value => asRecord(value));
    const binding = element.binding, currentVariable = variables.find(variable => variable.ref.name === binding.variableName), pageVariable = available.find(variable => variable.name === binding.variableName && variable.bindingScope === 'page'), savedVariable = pageVariable ? undefined : author.find(variable => variable.name === binding.variableName), currentValue = currentVariable ? currentVariable.value : savedVariable?.value;
    const update = (patch: Partial<BimElement['binding']>) => run(() => { change(value => changeBimElement(value, element.elementId, current => ({ ...current, binding: { ...current.binding, ...patch } }))); return '已更新构件关联'; });
    const sync = (toVariable: boolean) => run(() => {
        const { variableName, propertyKey } = binding; if (!variableName || !propertyKey) throw new Error('请先配置变量和属性字段');
        const variable = runtime?.variables.get({ scope: 'project', name: variableName }), page = session.availableVariables().find(item => item.name === variableName && item.bindingScope === 'page'), saved = page ? undefined : authorVariables(session.getSnapshot().document).find(item => item.name === variableName);
        if (!variable && !saved && !page) throw new Error('变量不存在：' + variableName);
        if (toVariable) { const value: unknown = getBimPropertyValue(element.properties, propertyKey); if (saved) session.execute({ type: 'upsert_variable', id: saved.id, variable: { value } }); else if (runtime && variable) runtime.variables.setValue({ scope: 'project', name: variableName }, value); else throw new Error('三维预览尚未就绪，无法更新运行变量'); return `已写入变量：${String(value ?? '')}`; }
        const value = variable ? variable.value : page ? page.value : saved!.value;
        change(current => changeBimElement(current, element.elementId, item => ({ ...item, properties: setBimPropertyValue(item.properties, propertyKey, value) })));
        return `已写回构件属性：${String(value ?? '')}`;
    });
    return <section aria-label="BIM 变量与告警关联"><h4>变量 / 告警关联</h4><FieldRow label="绑定变量"><Select label="BIM 绑定变量" value={binding.variableName ? 'variable:' + binding.variableName : 'none'} disabled={disabled} options={[{ value: 'none', label: '未绑定变量' }, ...names.map(name => ({ value: 'variable:' + name, label: name }))]} onValueChange={value => update({ variableName: value === 'none' ? '' : value.slice(9) })} /></FieldRow>
        <FieldRow label="绑定属性字段"><Select label="BIM 绑定属性字段" value={binding.propertyKey ? 'property:' + binding.propertyKey : 'none'} disabled={disabled} options={[{ value: 'none', label: '未绑定属性字段' }, ...[...new Set([...rows.map(row => row.key), binding.propertyKey].filter(Boolean))].map(key => ({ value: 'property:' + key, label: key }))]} onValueChange={value => update({ propertyKey: value === 'none' ? '' : value.slice(9) })} /></FieldRow>
        <div className="w3dr-device-actions"><Button size="sm" disabled={disabled || !binding.variableName || !binding.propertyKey} onClick={() => sync(true)}>属性 → 变量</Button><Button size="sm" disabled={disabled || !binding.variableName || !binding.propertyKey} onClick={() => sync(false)}>变量 → 属性</Button></div>
        <p className="w3dr-property-message">当前变量值：{pageVariable && !currentVariable ? '等待三维预览' : bimValueLabel(currentValue)}</p>
        <h4>关联告警规则</h4><div className="w3dr-bim-rule-list">{rules.length ? rules.map(rule => { const id = String(rule.id); return <label key={id}><Checkbox aria-label={'BIM 告警 ' + String(rule.name || id)} disabled={disabled} checked={binding.alarmRuleIds.includes(id)} onCheckedChange={value => update({ alarmRuleIds: value === true ? [...new Set([...binding.alarmRuleIds, id])] : binding.alarmRuleIds.filter(item => item !== id) })} />{String(rule.name || id)}</label>; }) : <p className="w3dr-property-message">暂无告警规则。</p>}</div>
        <div aria-label="BIM 告警运行状态">{binding.alarmRuleIds.map(id => { const rule = alarms.rules.find(rule => rule.id === id); return <p className="w3dr-property-message" key={id}>{rule?.name || id} · {alarmStatusLabel(rule?.status)}{rule?.error ? ' · ' + rule.error : ''}</p>; })}{alarms.activeAlarms.filter(alarm => binding.alarmRuleIds.includes(alarm.ruleId)).map(alarm => <div className="w3dr-bim-active-alarm" key={alarm.id}><strong>{alarm.title}</strong><p>{alarm.message}</p></div>)}</div>
    </section>;
}
