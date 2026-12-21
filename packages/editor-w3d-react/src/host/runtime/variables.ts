import { asRecord, type Config } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { booleanValue } from '../../runtime/variables.js';

export interface RuntimeVariableCommand { name?: string; operation?: string; value?: unknown; requestId?: string }
export function executeRuntimeVariableCommand(runtime: W3DRuntime | null, input: RuntimeVariableCommand = {}): Config {
    const command = asRecord(input), name = String(command.name || '').trim(), operation = String(command.operation || 'value').trim() || 'value';
    const requestId = command.requestId || '';
    if (!name) return { success: false, reason: 'invalid_variable_name', requestId };
    if (!runtime?.getScene()) return { success: false, reason: 'scene_not_initialized', name, requestId };
    const ref = { scope: 'project' as const, name }, variable = runtime.variables.get(ref);
    if (!variable) return { success: false, reason: 'variable_not_found', name, requestId };
    try {
        let value = command.value;
        if (operation === 'toggle' && variable.type === 'boolean') value = !variable.value;
        else if (variable.type === 'boolean') value = booleanValue(value);
        else if (variable.type === 'number') { const number = Number(value); value = Number.isFinite(number) ? number : 0; }
        runtime.variables.setValue(ref, value, { origin: 'w3d-runtime-command' });
        return { success: true, name, value: runtime.variables.getValue(ref), operation, requestId, runtimeEffect: true, persisted: false };
    } catch (reason) { return { success: false, reason: 'variable_update_failed', name, message: reason instanceof Error ? reason.message : String(reason), requestId }; }
}
