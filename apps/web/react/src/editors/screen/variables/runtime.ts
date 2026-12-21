import { createVariableRuntime, readVariableDefinitions, validateVariableValue, type VariableRuntime } from '@w3d/variables';

export function createPageVariables(initial: unknown) {
    const runtime = createVariableRuntime({ origin: 'react-page' }), listeners = new Set<() => void>();
    let declared: unknown, snapshot = { version: 0, error: '' };
    const publish = (error = snapshot.error) => { snapshot = { version: snapshot.version + 1, error }; listeners.forEach(listener => listener()); };
    runtime.subscribe(() => publish());
    const scope = {
        runtime,
        subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        getSnapshot: () => snapshot,
        definitions(value: unknown) {
            if (value === declared) return;
            declared = value;
            try { runtime.restore(readVariableDefinitions(value), { origin: 'document' }); publish(''); }
            catch (reason) { runtime.clear({ origin: 'document' }); publish(reason instanceof Error ? reason.message : '页面变量无效'); }
        },
        dispose() { listeners.clear(); }
    };
    scope.definitions(initial); return scope;
}
export function setRuntimeVariable(runtime: VariableRuntime, name: string, value: unknown, origin: string, validateType = false) {
    const ref = { scope: 'page' as const, name }, current = runtime.get(ref);
    if (!current) throw new Error('页面变量不存在：' + name);
    if (validateType) validateVariableValue(current.type, value);
    if (JSON.stringify(current.value) !== JSON.stringify(value)) runtime.setValue(ref, value, { origin });
}
