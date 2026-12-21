import { useEffect, useState, useSyncExternalStore } from 'react';
import type { W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { hitSubSelection, markerContextTypes } from '../../runtime/canvas/picking.js';
import { ContextMenu, type ContextMenuItem } from '../structure/ContextMenu.js';
import { BakedMeshPicking } from '../model/baked/Picking.js';
import { canvasContext, changeContextPoint } from './context.js';
import { EventErrorNotice } from '../events/ErrorNotice.js';

type MenuState = ReturnType<typeof canvasContext> & { x: number; y: number };
export function CanvasMenu({ runtime, session, openMesh }: { runtime: W3DRuntime | null; session: W3DSession; openMesh?(id: string): void }) {
    const ready = runtime?.ready;
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), [menu, setMenu] = useState<MenuState | null>(null), [picking, setPicking] = useState<string | null>(null), [error, setError] = useState('');
    useEffect(() => {
        let active = true, canvas: HTMLCanvasElement | undefined;
        setMenu(null); setPicking(null); setError('');
        const open = (event: MouseEvent) => {
            event.preventDefault();
            const pick = runtime?.getCanvasPick(event);
            if (!pick) { setMenu(null); return; }
            const current = session.getSnapshot(), context = canvasContext(pick, current.document.components, current.selection, current.canvasSubSelection);
            setError(''); setMenu(context.context || context.candidates.length ? { ...context, x: event.clientX, y: event.clientY } : null);
        };
        void ready?.then(() => { if (active) { canvas = runtime?.getScene()?.renderer.instance.domElement; canvas?.addEventListener('contextmenu', open); } }).catch(() => {});
        return () => { active = false; canvas?.removeEventListener('contextmenu', open); };
    }, [runtime, session, ready]);
    const component = snapshot.document.components.find(item => item.id === menu?.context?.componentId);
    useEffect(() => { if (picking && !snapshot.document.components.some(item => item.id === picking && !item.locked)) setPicking(null); }, [picking, snapshot.document.components]);
    const run = (work: () => void) => { try { work(); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '快捷操作失败'); } };
    const selectMesh = (id: string, name: string, meshMeta?: NonNullable<MenuState['context']>['meshMeta']) => {
        const current = session.getSnapshot().canvasSubSelection, identity = meshMeta || (current?.componentId === id && current.targetId === name ? current.meshMeta : undefined);
        session.setCanvasSubSelection({ componentId: id, targetType: 'mesh', targetId: name, ...(identity ? { meshMeta: identity } : {}) }); openMesh?.(id);
    };
    const items: ContextMenuItem[] = (menu?.candidates || []).map(candidate => ({ label: `选择组件：${candidate.componentName}（${candidate.componentType}）`, action: () => run(() => { session.select(candidate.componentId); session.setCanvasSubSelection(hitSubSelection(candidate)); }) }));
    if (menu?.context && component) {
        const context = menu.context;
        if (items.length) items.push({ divider: true });
        if (component.type === 'ModelLoader') items.push({ label: context.meshName ? '选择 Mesh：' + context.meshName : '选择 Mesh', disabled: !component.visible, action: () => run(() => { session.select(component.id); if (context.meshName) selectMesh(component.id, context.meshName, context.meshMeta); else setPicking(component.id); }) });
        if (markerContextTypes.includes(component.type)) items.push({ label: '快速添加点位', disabled: component.locked || !context.worldPoint, action: () => run(() => { changeContextPoint(session, context, 'add'); }) }, { label: '删除点位', danger: true, disabled: component.locked || !context.pointId, action: () => run(() => { changeContextPoint(session, context, 'delete'); }) });
    }
    return <><ContextMenu visible={Boolean(menu && items.length)} x={menu?.x || 0} y={menu?.y || 0} items={items} onVisibleChange={open => { if (!open) setMenu(null); }} onSelect={() => {}} restoreFocus={() => runtime?.getScene()?.renderer.instance.domElement.closest<HTMLElement>('.w3dr-viewport')?.focus({ preventScroll: true })} />
        {picking && <BakedMeshPicking componentId={picking} runtime={runtime} onPick={name => { run(() => selectMesh(picking, name)); setPicking(null); }} onClose={() => setPicking(null)} onError={setError} cancelLabel="取消画布 Mesh 选择" />}
        <EventErrorNotice message={error} onClose={() => setError('')} /></>;
}
