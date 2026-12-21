import { useEffect, useMemo, useSyncExternalStore, type RefObject } from 'react';
import { childLayout, locateComponents, selectionRoots, type GroupContainer, type Rect, type ScreenClipboard, type ScreenSession } from '@w3d/screen-core';
import { getSystemSettings } from '../../features/settings/store';
import { canvasComponent, elementRect, localDropRect, parentLayoutBox } from './layout/native';

let clipboard: ScreenClipboard | null = null;
const clipboardListeners = new Set<() => void>();
const subscribeClipboard = (listener: () => void) => { clipboardListeners.add(listener); return () => { clipboardListeners.delete(listener); }; };
const readClipboard = () => clipboard;

export function useScreenCommands(session: ScreenSession, onError: (message: string) => void, remoteBusy = false, prepareSave?: () => void | Promise<void>, prepareInput?: () => void, workspace?: RefObject<HTMLDivElement | null>) {
    const copied = useSyncExternalStore(subscribeClipboard, readClipboard);
    const commands = useMemo(() => {
        const run = (action: () => unknown) => {
            try { if (remoteBusy) throw new Error('当前工作区不可编辑，请稍后重试'); prepareInput?.(); action(); onError(''); }
            catch (reason) { onError(reason instanceof Error ? reason.message : '操作失败'); }
        };
        const copy = (cut = false) => run(() => {
            const snapshot = session.getSnapshot();
            if (!snapshot.selection.length) return;
            const next = session.copy();
            if (cut) session.removeComponents(snapshot.selection);
            clipboard = next; clipboardListeners.forEach(listener => listener());
        });
        const place = (ids: readonly string[], id: string | null, position: 'inside' | 'before' | 'after') => run(() => {
            const { document } = session.getSnapshot();
            const locations = locateComponents(document), target = locations.find(item => item.component.id === id);
            const parent = position === 'inside' ? target?.component : target?.parent;
            const mode = childLayout(document.editCanvasConfig, parent), selected = locations.filter(item => ids.includes(item.component.id));
            const host = workspace?.current?.querySelector<HTMLElement>('.screen-page-canvas > .screen-canvas-host');
            const canvas = host?.querySelector<HTMLElement>(':scope > .screen-stage > .screen-canvas');
            const legacy = mode === 'legacy-flex' || mode === 'grid';
            if (!host || !canvas || legacy || !selected.some(item => item.runtimeBounds) && !target?.runtimeBounds ||
                position !== 'inside' && (!id || selected.every(item => item.list === target?.list) || Boolean(target?.parent?.groupList === target?.list))) {
                if (position === 'inside') return session.reparent(ids, id);
                if (id) return session.place(ids, id, position);
                return;
            }
            const element = parent && canvasComponent(host, parent.id);
            const anchor = id && position !== 'inside' ? canvasComponent(host, id) : undefined;
            const surface = anchor && parentLayoutBox(anchor) ||
                element?.querySelector<HTMLElement>('[data-layout-owner="' + CSS.escape(parent!.id) + '"]') || canvas;
            const origin = canvas.getBoundingClientRect();
            const scale = Number(canvas.style.getPropertyValue('--screen-scale')) || 1;
            const scaleY = Number(canvas.style.getPropertyValue('--screen-scale-y')) || scale;
            const rects: Record<string, Rect> = {};
            for (const item of selected) {
                const element = canvasComponent(host, item.component.id);
                rects[item.component.id] = localDropRect(surface, element ? elementRect(element, origin, scale, scaleY) : item.world, origin, scale, scaleY);
            }
            const flow = target?.position === 'flow' && position !== 'inside' || position === 'inside' && (mode === 'flow' || mode === 'flex');
            return session.placeLayout(ids, {
                parentId: parent?.id ?? null, position: flow ? 'flow' : 'absolute', rects,
                ...(position !== 'inside' && id ? { anchorId: id, side: position } : {})
            }, { label: '移动图层' });
        });
        const paste = (source: ScreenClipboard, duplicate: boolean) => {
            const snapshot = session.getSnapshot(), roots = selectionRoots(snapshot.document, snapshot.selection);
            const parent = roots[0]?.parent, flow = roots.length > 0 && roots.every(item => item.position === 'flow' && item.parent === parent);
            const target = duplicate ? flow ? parent : undefined : roots.length === 1 && roots[0].component.childrenList ? roots[0].component : flow ? parent : undefined;
            const layout = childLayout(snapshot.document.editCanvasConfig, target);
            const parentId = target && (flow || layout === 'flow' || layout === 'flex') ? target.id : undefined;
            return session.paste(source, () => crypto.randomUUID(), parentId ? { parentId } : undefined);
        };
        return {
            run, copy: () => copy(), cut: () => copy(true),
            paste: () => run(() => { if (clipboard) paste(clipboard, false); }),
            duplicate: () => run(() => { if (session.getSnapshot().selection.length) paste(session.copy(), true); }),
            remove: () => run(() => session.removeComponents(session.getSnapshot().selection)),
            group: (container: GroupContainer = false) => run(() => session.group(session.getSnapshot().selection, crypto.randomUUID(), container)),
            ungroup: () => run(() => session.ungroup(session.getSnapshot().selection)),
            selectAll: () => run(() => session.select(session.getSnapshot().document.componentList.map(component => component.id))),
            lock: (locked: boolean) => run(() => session.setStatus(session.getSnapshot().selection, { lock: locked })),
            hide: (hide: boolean) => run(() => session.setStatus(session.getSnapshot().selection, { hide })),
            place,
            moveOut: () => place(session.getSnapshot().selection, null, 'inside')
        };
    }, [session, onError, prepareInput, remoteBusy, workspace]);
    useEffect(() => {
        const shortcut = (event: KeyboardEvent) => {
            if (event.defaultPrevented) return;
            const target = event.target instanceof HTMLElement ? event.target : null;
            const key = event.key.toLowerCase(), modifier = event.ctrlKey || event.metaKey;
            if (target?.closest('[role="dialog"],[role="menu"],[role="listbox"],[data-agent-shell]')) {
                if (modifier && key === 's') event.preventDefault();
                return;
            }
            if (modifier && key === 's') {
                event.preventDefault();
                if (remoteBusy) { onError('页面操作处理中，请稍后保存'); return; }
                try {
                    const prepared = prepareSave?.();
                    target?.blur();
                    void Promise.resolve(prepared).then(() => session.save().catch(() => undefined))
                        .catch(reason => onError(reason instanceof Error ? reason.message : '保存前检查失败'));
                }
                catch (reason) { onError(reason instanceof Error ? reason.message : '保存前检查失败'); }
                return;
            }
            if (target?.closest('input,textarea,select,[contenteditable="true"],[role="combobox"],[role="listbox"],[role="menu"],[data-runtime-control]')) return;
            const selection = session.getSnapshot().selection;
            if (modifier && key === 'z') { event.preventDefault(); commands.run(() => event.shiftKey ? session.redo() : session.undo()); }
            else if (modifier && key === 'y') { event.preventDefault(); commands.run(session.redo); }
            else if (modifier && key === 'a') { event.preventDefault(); commands.selectAll(); }
            else if (modifier && key === 'c') { event.preventDefault(); commands.copy(); }
            else if (modifier && key === 'x') { event.preventDefault(); commands.cut(); }
            else if (modifier && key === 'v') { event.preventDefault(); commands.paste(); }
            else if (modifier && key === 'd') { event.preventDefault(); commands.duplicate(); }
            else if (modifier && key === 'g') { event.preventDefault(); if (event.shiftKey) commands.ungroup(); else commands.group(); }
            else if (modifier && key === 'l') { event.preventDefault(); commands.lock(!event.shiftKey); }
            else if (modifier && key === 'h') { event.preventDefault(); commands.hide(event.shiftKey); }
            else if (key === 'delete' || key === 'backspace') { if (selection.length) { event.preventDefault(); commands.remove(); } }
            else if (key === 'escape') commands.run(() => session.select([]));
            else if (['arrowleft', 'arrowright', 'arrowup', 'arrowdown'].includes(key) && selection.length) {
                event.preventDefault(); const step = getSystemSettings().chartMoveDistance * (event.shiftKey || modifier ? 10 : 1);
                commands.run(() => session.move(selection, key === 'arrowleft' ? -step : key === 'arrowright' ? step : 0, key === 'arrowup' ? -step : key === 'arrowdown' ? step : 0));
            } else if (key === 'pageup' || key === 'pagedown') {
                if (selection.length) { event.preventDefault(); commands.run(() => session.reorder(selection, key === 'pageup' ? event.shiftKey ? 'front' : 'forward' : event.shiftKey ? 'back' : 'backward')); }
            } else if (key === 'enter' && selection.length === 1) {
                const item = locateComponents(session.getSnapshot().document).find(location => location.component.id === selection[0]);
                if (item?.component.groupList || item?.component.childrenList) { event.preventDefault(); commands.run(() => session.select((item.component.groupList || item.component.childrenList || []).map(child => child.id))); }
            }
        };
        const beforeUnload = (event: BeforeUnloadEvent) => { if (session.getSnapshot().dirty) { event.preventDefault(); event.returnValue = ''; } };
        document.addEventListener('keydown', shortcut); window.addEventListener('beforeunload', beforeUnload);
        return () => { document.removeEventListener('keydown', shortcut); window.removeEventListener('beforeunload', beforeUnload); };
    }, [session, commands, remoteBusy, onError, prepareSave]);
    return { ...commands, canPaste: Boolean(copied?.components.length), clearClipboard: () => { clipboard = null; clipboardListeners.forEach(listener => listener()); } };
}
export type ScreenCommands = ReturnType<typeof useScreenCommands>;
