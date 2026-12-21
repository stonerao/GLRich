import { sceneContentHash } from '@w3d/contracts/scene-content-hash';
import { createDocumentComponent, type W3DSession } from '@w3d/editor-w3d-react/core';
import type { W3DEditorCommandHandles } from '@w3d/editor-w3d-react/host';
import type { Scene } from 'three';

export interface ModelViewport {
    scene: () => Scene | undefined;
    redraw: () => void;
    focus: (id: string) => void;
    retry: (id: string) => void;
}
interface PlacementTarget {
    id: string; baseRevision: number; fingerprint: string; editorInstanceId: string; anchorId?: string;
    asset?: { id: string; url: string; name: string };
}
export type PlacementInput = Required<Pick<PlacementTarget, 'asset'>> & PlacementTarget;
export function modelPlacement(session: W3DSession, wait: NonNullable<W3DEditorCommandHandles['waitComponentReady']>, instance: string, viewport?: ModelViewport) {
    const inspect = (task: PlacementTarget) => {
        const before = session.getSnapshot(), id = 'blender-' + task.id;
        const existing = before.document.components.find(item => item.id === id);
        const modified = Boolean(existing && (!task.asset || existing.type !== 'ModelLoader' || existing.config.modelResourceId !== task.asset.id || existing.config.url !== task.asset.url));
        const anchor = before.document.components.find(item => item.id === task.anchorId);
        const picked = anchor?.config.position;
        const hasPosition = Array.isArray(picked) && picked.length === 3 && picked.every(Number.isFinite);
        const stale = instance !== task.editorInstanceId || before.revision !== task.baseRevision || Boolean(task.anchorId && !anchor);
        return { before, id, existing, modified, stale, position: hasPosition ? [...picked] : [0, 0, 0], anchor: hasPosition ? anchor!.name : '场景原点' };
    };
    const check = async (task: PlacementTarget, signal: AbortSignal) => {
        const target = inspect(task);
        if (target.existing) throw Error('场景里已有该模型，请核对后再操作');
        if (target.stale || await sceneContentHash(target.before.document) !== task.fingerprint ||
            target.before.document !== session.getSnapshot().document || target.before.revision !== session.getSnapshot().revision)
            throw Error('场景版本已变化，请先核对当前场景和落点');
        signal.throwIfAborted();
        return target;
    };
    const preview = async (task: PlacementTarget, load: () => Promise<ArrayBuffer>, signal: AbortSignal, invalidate: () => void) => {
        const scene = viewport?.scene();
        if (!scene) throw Error('三维画布尚未就绪，请稍后重试');
        const { before, position } = await check(task, signal);
        const unsubscribe = session.subscribe(() => {
            const current = session.getSnapshot();
            if (current.document !== before.document || current.revision !== before.revision || viewport?.scene() !== scene) invalidate();
        });
        signal.addEventListener('abort', unsubscribe, { once: true });
        const [bytes, { showModelPreview }] = await Promise.all([load(), import('./model-preview')]);
        if (viewport?.scene() !== scene) throw Error('三维画布已切换，请重新预览');
        await showModelPreview(scene, bytes, position, signal, viewport.redraw);
        if (!signal.aborted && viewport?.scene() !== scene) invalidate();
    };
    const locate = (task: PlacementTarget) => {
        const { existing, modified, id } = inspect(task);
        if (!existing || modified || !viewport?.scene()) throw Error('无法定位原模型，请在场景树中核对');
        session.select(id);
        viewport.focus(id);
    };
    const waitForLoad = (componentId: string, signal: AbortSignal) =>
        wait({ componentId, state: 'modelLoaded', timeoutMs: 120000 }, signal);
    const place = async (task: PlacementInput, action: 'add' | 'undo' | 'retry', signal: AbortSignal, saved: () => Promise<void>) => {
        signal.throwIfAborted();
        const { before, id, existing, modified } = inspect(task);
        if (modified) throw Error('原模型组件已被修改，请在场景树中核对');
        if (!existing && action !== 'add') throw Error('当前场景未找到原模型，请重新核对场景');
        if (action === 'undo') {
            await session.commitAgent([{ type: 'remove_component', id }], before.revision, signal);
            if (inspect(task).existing) throw Error('场景中仍有原模型，请重新加载后核对');
            return;
        }
        if (!existing) {
            const { position } = await check(task, signal);
            const model = createDocumentComponent('ModelLoader', before.document.components);
            model.id = id; model.name = task.asset.name;
            model.config = { ...model.config, id, name: model.name, url: task.asset.url, format: 'glb', modelResourceId: task.asset.id,
                position, sizeMode: 'scale', anchorMode: 'ground-center' };
            await session.commitAgent([{ type: 'add_component', component: model }], before.revision, signal);
            const readback = inspect(task);
            if (!readback.existing || readback.modified) throw Error('未能核实模型写入结果，请重新加载后核对');
        }
        await saved();
        signal.throwIfAborted();
        if (existing) viewport?.retry(id);
        await waitForLoad(id, signal);
    };
    return Object.assign(place, { inspect, check, waitForLoad, subscribe: session.subscribe, snapshot: session.getSnapshot,
        preview: viewport ? preview : undefined, locate: viewport ? locate : undefined });
}
