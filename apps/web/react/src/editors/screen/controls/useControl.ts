import { useState } from 'react';
import { inputValueKey, type DataRecord } from '@w3d/screen-core';
import type { ScreenRendererProps } from '../types';
import { usePageControlContext } from '../data/provider';
import { changeInputOption, inputBinding } from './interaction';

export function useControl({ component, editing, interacting }: ScreenRendererProps) {
    const context = usePageControlContext(), [error, setError] = useState(''), binding = inputBinding(component, inputValueKey(component) || '');
    const canInteract = Boolean(context && (!editing || interacting) && component.option.disabled !== true && component.option.enabled !== false && (!binding.type || binding.type === 'variable'));
    const patch = (value: DataRecord, valueKey?: string) => {
        if (!context) return false;
        try { changeInputOption({ component, patch: value, valueKey, session: editing ? context.session : undefined, runtime: context.scope.variables.runtime, update: patch => context.scope.events.updateOption(component.id, patch) }); setError(''); return true; }
        catch (reason) { setError(reason instanceof Error ? reason.message : '控件修改失败'); return false; }
    };
    const emit = async (payload: DataRecord, eventKey: string | false = String(component.option.componentInteractEventKey || 'selectData')) => {
        if (!context || editing || !context.eventsEnabled) return;
        const data = { componentId: component.id, timestamp: Date.now(), ...payload }, chartKey = String(component.chartConfig?.chartKey || 'V' + component.key);
        if (eventKey !== false) await context.scope.events.emit(component.id, chartKey + ':' + eventKey, data);
        await context.scope.events.emit(component.id, 'dataChange', data);
    };
    return { context, canInteract, error: context?.error || error, patch, emit };
}
