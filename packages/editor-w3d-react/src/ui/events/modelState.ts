import type { W3DComponent } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';
import type { TargetNode } from './targetTree.js';

interface TargetModel extends RuntimeEvents {
    getModelStructureTree?(options: { maxNodes: number; maxDepth: number }): TargetNode[];
    getMeshCount?(): number;
    getAllMeshes?(): unknown[];
    isLoading?: boolean;
}

const events = ['loadStart', 'loadComplete', 'loaded', 'loadError', 'error'] as const;
function read(instance: TargetModel | null) {
    let nodes: TargetNode[] = [];
    try { nodes = instance?.getModelStructureTree?.({ maxNodes: 2000, maxDepth: 80 }) || []; }
    catch (error) { console.warn('事件模型结构读取失败', error); }
    return { nodes, count: instance?.getMeshCount?.() ?? instance?.getAllMeshes?.().length ?? 0, loading: instance?.isLoading === true };
}

export function useEventModel(component: W3DComponent, runtime: W3DRuntime | null) {
    return useRuntimeState<TargetModel, ReturnType<typeof read>>(runtime, component.type === 'ModelLoader' ? component.name : '', events, read);
}
