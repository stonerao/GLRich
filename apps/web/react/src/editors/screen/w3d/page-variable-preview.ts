import { createVariableRuntime, type VariableRuntime } from '@w3d/variables';

export function createPageVariablePreview(source?: VariableRuntime) {
    if (!source) return { runtime: undefined, dispose() {} };
    const runtime = createVariableRuntime({ initialVariables: source.list('page') });
    const unsubscribe = source.subscribe(() => runtime.restore(source.list('page'), { origin: 'page-editor-preview' }));
    return { runtime, dispose: unsubscribe };
}
