import { createVariableRuntime, migrateEditorW3DProjectVariables, type VariableDefinition, type VariableRuntime } from '@w3d/variables';
import { asRecord, fieldPatch, mergeConfig } from '../core/document.js';
import type { W3DComponent, W3DProject } from '../core/types.js';
import { scaleValue, vector3 } from '../core/transform.js';

export const booleanValue = (value: unknown) => typeof value === 'string' ? !['false', '0', 'off', 'no', 'hidden', 'hide', ''].includes(value.trim().toLowerCase()) : Boolean(value);
export function createSceneVariables(initial: W3DProject, changed: () => void, shared?: VariableRuntime) {
    const runtime = createVariableRuntime({ origin: 'w3d-runtime' });
    let definitions = '', applying = false, sharedNames = new Set<string>(), base: VariableDefinition[] = [];
    const local = (variable: VariableDefinition): VariableDefinition => ({ ...variable, ref: { scope: 'project', name: variable.ref.name } });
    function syncShared() {
        const variables = shared?.list('page') || [], names = new Set(variables.map(variable => variable.ref.name));
        for (const name of sharedNames) if (!names.has(name)) { const original = base.find(variable => variable.ref.name === name); if (original) runtime.upsert(local(original), { origin: 'page-bridge' }); else runtime.remove({ scope: 'project', name }, { origin: 'page-bridge' }); }
        for (const variable of variables) {
            const current = runtime.get({ scope: 'project', name: variable.ref.name });
            if (!current || current.type !== variable.type || JSON.stringify(current.value) !== JSON.stringify(variable.value)) runtime.upsert({ ...local(variable), id: current?.id || variable.id }, { origin: 'page-bridge' });
        }
        sharedNames = names;
    }
    const adopt = (project: W3DProject) => {
        const key = JSON.stringify([project.sharedVariables, project.variables]); if (key === definitions) return;
        applying = true;
        try { base = migrateEditorW3DProjectVariables(project).variables; runtime.restore(base.map(local)); sharedNames.clear(); syncShared(); definitions = key; }
        finally { applying = false; }
    };
    adopt(initial);
    const unsubscribeLocal = runtime.subscribe(change => {
        if (applying) return;
        applying = true;
        try {
            if (shared && change.variable) {
                const variable = change.variable, current = shared.get({ scope: 'page', name: variable.ref.name });
                if (current) { if (JSON.stringify(current.value) !== JSON.stringify(variable.value)) shared.setValue(current.ref, variable.value, { origin: 'w3d-bridge' }); }
                else shared.upsert({ ...variable, ref: { scope: 'page', name: variable.ref.name } }, { origin: 'w3d-bridge' });
            }
        } finally { applying = false; }
        changed();
    });
    const unsubscribeShared = shared?.subscribe(() => { if (applying) return; applying = true; try { syncShared(); } finally { applying = false; } changed(); });
    return { runtime, adopt,
        project(component: W3DComponent): W3DComponent {
            const bindings = asRecord(component.variableBindings); if (!Object.keys(bindings).length) return component;
            let result = { ...component, config: { ...component.config } };
            for (const [property, name] of Object.entries(bindings)) {
                if (typeof name !== 'string' || !name.trim()) continue;
                const value = runtime.getValue({ scope: 'project', name: name.trim() }); if (value === undefined) continue;
                if (property.split('.').some(key => ['__proto__', 'constructor', 'prototype'].includes(key))) throw new Error('变量绑定包含不支持的属性路径');
                if (['visible', 'previewVisible', 'locked'].includes(property)) result = { ...result, [property]: booleanValue(value) };
                else if (property === 'name') result = { ...result, name: String(value) };
                else if (property === 'position' || property === 'rotation') result.config = { ...result.config, [property]: vector3(value, vector3(component.config[property])) };
                else if (property === 'scale') result.config = { ...result.config, scale: scaleValue(value, component.config.scale) };
                else result.config = mergeConfig(result.config, fieldPatch(property, value));
            }
            return result;
        },
        dispose() { unsubscribeLocal(); unsubscribeShared?.(); }
    };
}
