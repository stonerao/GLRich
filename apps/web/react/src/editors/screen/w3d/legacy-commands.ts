import { findComponentById, record, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import type { createPageEvents } from '../runtime/events';

type PageEvents = ReturnType<typeof createPageEvents>;
type Run = (command: DataRecord, project: DataRecord, current: () => boolean) => Promise<DataRecord>;

function componentCommand(value: unknown): DataRecord | null {
    const input = record(value), alias = typeof input.action === 'string' && !input.method;
    const method = alias ? input.action === 'reset' ? 'reset' : 'start' : typeof input.method === 'string' ? input.method.trim() : '';
    if (!method) return null;
    return {
        method,
        componentId: typeof input.componentId === 'string' ? input.componentId : '',
        componentName: typeof input.componentName === 'string' ? input.componentName : '',
        componentType: alias ? 'ExplodedView' : typeof input.componentType === 'string' ? input.componentType : '',
        args: Array.isArray(input.args) ? [...input.args] : [],
        requestId: typeof input.requestId === 'string' ? input.requestId : '',
        strictComponentMatch: input.strictComponentMatch === true
    };
}

function variableCommand(value: unknown): DataRecord | null {
    const input = record(value), name = typeof input.name === 'string' ? input.name.trim() : '';
    if (!name) return null;
    return { name, value: input.value, operation: typeof input.operation === 'string' ? input.operation.trim() : 'value', requestId: typeof input.requestId === 'string' ? input.requestId : '' };
}

export function installLegacySceneCommands({ id, events, option, document, project, sceneIssue, component, variable }: {
    id: string;
    events: PageEvents;
    option: DataRecord;
    document: () => ScreenDocument | undefined;
    project: () => DataRecord;
    sceneIssue: (project: DataRecord, fingerprint: string) => '' | 'scene_changed' | 'scene_not_initialized';
    component: Run;
    variable: Run;
}) {
    let active = true, lastComponent = option.__w3dCommand || option.__w3dExplodedViewCommand, lastVariable = option.__w3dVariableCommand;
    let queue = Promise.resolve();
    const enqueue = (command: DataRecord, kind: 'component' | 'variable', source: ScreenDocument, expected: DataRecord, fingerprint: string) => {
        queue = queue.then(async () => {
            const pageCurrent = () => active && document() === source && Boolean(findComponentById(events.projectInput(source), id));
            if (!pageCurrent()) return;
            let result: DataRecord;
            const issue = sceneIssue(expected, fingerprint);
            if (issue) result = { success: false, reason: issue };
            else {
                try { result = await (kind === 'component' ? component : variable)(command, expected, () => !sceneIssue(expected, fingerprint)); }
                catch (error) { result = { success: false, reason: 'scene_command_failed', message: error instanceof Error ? error.message : String(error) }; }
                const currentIssue = sceneIssue(expected, fingerprint);
                if (currentIssue) result = { success: false, reason: currentIssue };
            }
            if (!pageCurrent()) return;
            events.updateOption(id, { __w3dCommandResult: {
                success: Boolean(result.success), reason: result.reason || '', method: result.method || (kind === 'variable' ? 'updateVariable' : command.method) || '',
                componentId: result.componentId || command.componentId || '', componentType: result.componentType || command.componentType || '',
                requestId: result.requestId || command.requestId || '', timestamp: Date.now(),
                ...(typeof result.message === 'string' ? { message: result.message } : {}),
                ...(Array.isArray(result.candidates) ? { candidates: result.candidates } : {})
            } });
        });
    };
    const read = () => {
        const source = document(); if (!active || !source) return;
        const current = findComponentById(events.projectInput(source), id); if (!current) return;
        const value = current.option, rawComponent = value.__w3dCommand || value.__w3dExplodedViewCommand, rawVariable = value.__w3dVariableCommand;
        const nextComponent = rawComponent !== lastComponent ? componentCommand(rawComponent) : null;
        const nextVariable = rawVariable !== lastVariable ? variableCommand(rawVariable) : null;
        lastComponent = rawComponent; lastVariable = rawVariable;
        if (!nextComponent && !nextVariable) return;
        const expected = project(), fingerprint = JSON.stringify([value.projectData, value.projectSource]), patch: DataRecord = {};
        if (nextComponent) { patch.__w3dCommand = null; patch.__w3dExplodedViewCommand = null; lastComponent = null; }
        if (nextVariable) { patch.__w3dVariableCommand = null; lastVariable = null; }
        events.updateOption(id, patch);
        if (nextComponent) enqueue(nextComponent, 'component', source, expected, fingerprint);
        if (nextVariable) enqueue(nextVariable, 'variable', source, expected, fingerprint);
    };
    const unsubscribe = events.subscribe(read);
    read();
    return () => { active = false; unsubscribe(); };
}
