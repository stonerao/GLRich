import { useLayoutEffect, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import { cliRuntimeVariableValueSchema, type CliRuntimeVariableAction, type CliRuntimeVariableResult } from '@w3d/contracts/schemas';
import { createVariableKey, validateVariableValue, type VariableDefinition, type VariableRef } from '@w3d/variables';
import { usePageControlContext } from '../data/provider';

type VariableTarget = Pick<VariableDefinition, 'id' | 'type' | 'ref'>;
export type ScreenVariableControl = (action: CliRuntimeVariableAction, target: VariableTarget) => CliRuntimeVariableResult;

const variableKey = ({ scope, ownerId, name }: VariableRef) => createVariableKey(scope, ownerId, name);

export function CliPageVariableBinding({ control }: { control: RefObject<ScreenVariableControl | null> }) {
    const page = usePageControlContext(), runtime = page?.scope.variables.runtime, events = page?.scope.events;
    useLayoutEffect(() => {
        if (!runtime || !events) return;
        const versions = new Map<string, string>();
        const unsubscribe = runtime.subscribe(change => {
            if (change.ref) versions.delete(variableKey(change.ref));
            else versions.clear();
        });
        const observe = ({ value, ref, type }: VariableDefinition) => {
            try {
                validateVariableValue(type, value);
                const parsed = cliRuntimeVariableValueSchema.safeParse(value);
                if (!parsed.success) return;
                const key = variableKey(ref), version = versions.get(key) ?? crypto.randomUUID();
                versions.set(key, version);
                return { version, value: parsed.data };
            } catch {
                return undefined;
            }
        };
        control.current = (action, target) => {
            if (!events.isActive() || target.ref.scope !== 'page' || target.id !== action.variableId) return { ok: false, reason: 'unavailable' };
            const current = runtime.get(target.ref);
            if (!current || current.id !== target.id || current.type !== target.type) return { ok: false, reason: 'unavailable' };
            const before = observe(current);
            if (!before) return { ok: false, reason: 'value-unavailable' };
            if (action.type === 'preview.variable.inspect') return { ok: true, variable: before };
            if (action.expectedVersion !== before.version) return { ok: false, reason: 'state-changed', variable: before };
            validateVariableValue(current.type, action.value);
            flushSync(() => runtime.setValue(current.ref, action.value, { origin: 'cli-preview' }));
            const after = events.isActive() && runtime.get(current.ref);
            const variable = after && after.id === target.id && after.type === target.type ? observe(after) : undefined;
            return variable ? { ok: true, variable, previousVersion: before.version } : { ok: false, reason: 'unconfirmed' };
        };
        return () => { control.current = null; unsubscribe(); };
    }, [control, events, runtime]);
    return null;
}
