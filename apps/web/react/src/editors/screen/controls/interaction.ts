import { findComponentById, inputValueKey, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readVariableDefinitions, saveVariableDefinition, validateVariableValue, type VariableRef, type VariableRuntime } from '@w3d/variables';

export function inputBinding(component: ScreenComponent, key: string) {
    const bindings = record(component.variableBindings); return record(bindings[key] || (key === inputValueKey(component) ? bindings.value : undefined));
}
function variableReference(binding: DataRecord): VariableRef {
    const ref = record(binding.ref), value = String(ref.name || binding.sourceValue || binding.value || ''), parts = value.split(':');
    if (ref.name) return { scope: ref.scope === 'project' || ref.scope === 'sceneLocal' ? ref.scope : 'page', name: value, ...(ref.ownerId ? { ownerId: String(ref.ownerId) } : {}) };
    if (parts.length === 3 && ['page', 'project', 'sceneLocal'].includes(parts[0])) return { scope: parts[0] as VariableRef['scope'], ownerId: parts[1] || undefined, name: parts[2] };
    return { scope: 'page', name: value };
}
export function emptySingleControlValue(component: ScreenComponent, key: string, runtime?: VariableRuntime) {
    const binding = inputBinding(component, key);
    const type = binding.type === 'variable' ? runtime?.get(variableReference(binding))?.type : undefined;
    return type && type !== 'string' ? null : '';
}
export function emptySingleSelectValue(component: ScreenComponent, runtime?: VariableRuntime) {
    return component.option.showAll ? emptySingleControlValue(component, 'selectValue', runtime) : null;
}
export function changeInputOption(input: { component: ScreenComponent; patch: DataRecord; valueKey?: string; session?: ScreenSession; runtime: VariableRuntime; update: (patch: DataRecord) => void }) {
    const binding = input.valueKey ? inputBinding(input.component, input.valueKey) : {}, ref = binding.type === 'variable' ? variableReference(binding) : undefined;
    if (input.session) {
        input.session.execute({ label: '修改输入控件的值' }, document => {
            const target = findComponentById(document, input.component.id); if (!target) throw new Error('输入控件已不存在');
            target.option = { ...target.option, ...structuredClone(input.patch) };
            if (ref) {
                const variable = readVariableDefinitions(document.editCanvasConfig.variables).find(variable => variable.ref.name === ref.name && variable.ref.scope === ref.scope && variable.ref.ownerId === ref.ownerId);
                if (!variable) throw new Error('绑定的变量不存在：' + ref.name);
                document.editCanvasConfig.variables = saveVariableDefinition(document.editCanvasConfig.variables, { ...variable, value: input.patch[input.valueKey!] }, variable.id);
            }
        }); return;
    }
    const commitVariable = prepareRuntimeInputChange(input);
    input.update(input.patch);
    commitVariable();
}

export function prepareRuntimeInputChange(input: { component: ScreenComponent; patch: DataRecord; valueKey?: string; runtime: VariableRuntime }) {
    const binding = input.valueKey ? inputBinding(input.component, input.valueKey) : {}, ref = binding.type === 'variable' ? variableReference(binding) : undefined;
    if (ref) { const variable = input.runtime.get(ref); if (!variable) throw new Error('绑定的变量不存在：' + ref.name); validateVariableValue(variable.type, input.patch[input.valueKey!]); }
    return () => { if (ref) input.runtime.setValue(ref, input.patch[input.valueKey!], { origin: 'input-control' }); };
}
