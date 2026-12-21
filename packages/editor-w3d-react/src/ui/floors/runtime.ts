import { useCallback, useEffect, useRef, useState } from 'react';
import type { Object3D } from 'three';
import type { W3DComponent, W3DProject, W3DSession } from '../../core/index.js';
import { bindingComponent } from '../../core/references.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';
import { floorTree } from './tree.js';

interface ModelInstance extends RuntimeEvents { model?: Object3D | null; componentScene?: Object3D; getAllMeshes?(): Object3D[] }
interface FloorInstance extends RuntimeEvents { currentState: string; selectedFloorIndex: string | null; start(): void; reset(): void; selectFloor(key: string): void; deselectFloor(): void; getFloorIndices(): string[] }
const modelEvents = ['loadStart', 'loadComplete', 'loadError', 'configUpdated'] as const, floorEvents = ['exploded', 'reset', 'floorSelected', 'floorDeselected', 'bindingsChanged'] as const;
const readModel = (model: ModelInstance | null) => floorTree(model?.model?.children || model?.componentScene?.children || [], model?.getAllMeshes?.() || []);
const readFloors = (instance: FloorInstance | null) => ({ state: instance?.currentState || 'normal', selected: instance?.selectedFloorIndex ?? null, indices: instance?.getFloorIndices() || [] });
export function useFloorRuntime(component: W3DComponent, project: W3DProject, session: W3DSession, runtime: W3DRuntime | null) {
    const loader = bindingComponent(project.components, component.config.selectedLoaderId, 'ModelLoader'), [refresh, setRefresh] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false), mounted = useRef(false), ticket = useRef(0);
    const read = useCallback((instance: ModelInstance | null) => { void refresh; return readModel(instance); }, [refresh]);
    const model = useRuntimeState<ModelInstance, ReturnType<typeof readModel>>(runtime, loader?.name || '', modelEvents, read), floor = useRuntimeState<FloorInstance, ReturnType<typeof readFloors>>(runtime, component.name, floorEvents, readFloors);
    useEffect(() => { mounted.current = true; setError(''); setBusy(false); return () => { mounted.current = false; ticket.current++; }; }, [component.id, runtime, floor.instance]);
    const run = async (action: 'start' | 'reset' | 'select' | 'deselect', key?: string) => {
        const turn = ++ticket.current; setBusy(true); const cleanup = action === 'reset' || action === 'deselect';
        try {
            if (!runtime || !floor.instance) throw new Error('楼层爆炸图尚未就绪');
            await runtime.update(session.getSnapshot().document);
            if (!mounted.current || turn !== ticket.current) return;
            const current = session.getSnapshot().document.components.find(item => item.id === component.id), instance = current && runtime.getScene()?.componentManager.get(current.name) as unknown as FloorInstance | null;
            if (!current || instance !== floor.instance) throw new Error('楼层组件已切换，请重试');
            if (current.locked && !cleanup) throw new Error('请先解锁楼层组件');
            if (action === 'select') { if (!instance.getFloorIndices().includes(String(key))) throw new Error('该楼层尚未保存或模型尚未加载'); if (instance.selectedFloorIndex === key) instance.deselectFloor(); else instance.selectFloor(String(key)); }
            else if (action === 'start') { if (instance.currentState !== 'exploded') instance.start(); }
            else if (action === 'reset') { if (instance.currentState !== 'normal') instance.reset(); }
            else instance.deselectFloor();
            setError('');
        } catch (reason) { if (mounted.current && turn === ticket.current) setError(reason instanceof Error ? reason.message : '楼层预览操作失败'); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    return { loader, tree: model.data, status: floor.data, ready: Boolean(floor.instance), busy, error, setError, run, refresh: () => setRefresh(value => value + 1) };
}
export type FloorRuntime = ReturnType<typeof useFloorRuntime>;
