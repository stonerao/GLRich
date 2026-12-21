import type { Component, Scene } from '@w3d/engine';
import { asRecord, type W3DComponent } from '../core/index.js';

type VisibilityFilter = (component: W3DComponent) => boolean;
type Ownership = { instances: Set<Component>; ids: Set<string>; names: Set<string> };
type Root = { visible: boolean };

interface RootVisibility {
    root: Root;
    visible: boolean;
    requested?: boolean;
    restore?: () => void;
}

interface Mask {
    instance: Component;
    original: Component['setVisible'];
    own: PropertyDescriptor | undefined;
    wrapper: Component['setVisible'];
    listener: (value: unknown) => void;
    desired: boolean;
    edited: boolean;
    writing: boolean;
    refreshRequested: boolean;
    roots: RootVisibility[];
}

const text = (value: unknown) => typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';

function rootsOf(instance: Component): RootVisibility[] {
    const item = asRecord(instance), roots = new Set<Root>();
    for (const value of [instance, item.componentScene, item.group, item.object3d, item.mesh, item.model]) {
        if (value && typeof value === 'object' && typeof asRecord(value).visible === 'boolean') roots.add(value as Root);
    }
    return [...roots].map(root => ({ root, visible: root.visible }));
}

function guardRoot(mask: Mask, entry: RootVisibility, schedule: () => void) {
    const { root } = entry;
    const descriptor = Object.getOwnPropertyDescriptor(root, 'visible');
    if (!descriptor?.configurable || !descriptor.writable) return;
    const hidden = () => false;
    Object.defineProperty(root, 'visible', {
        configurable: true,
        enumerable: descriptor.enumerable,
        get: hidden,
        set(visible: boolean) {
            if (mask.writing) return;
            entry.requested = visible;
            if (root === mask.instance) {
                mask.desired = visible !== false;
                mask.edited = true;
                mask.refreshRequested = true;
                schedule();
            }
        }
    });
    entry.restore = () => {
        if (Object.getOwnPropertyDescriptor(root, 'visible')?.get === hidden)
            Object.defineProperty(root, 'visible', { ...descriptor, value: false });
    };
}

function hide(mask: Mask, options: { emit?: boolean }) {
    mask.writing = true;
    try { return mask.original.call(mask.instance, false, options); }
    finally { mask.writing = false; }
}

export function createUnmanagedVisibility(scene: Scene, host: { filter(): VisibilityFilter | undefined; ownership(): Ownership; onError?(message: string): void }) {
    const masks = new Map<Component, Mask>();
    let disposed = false, queued = false;
    let render: ReturnType<Scene['getRuntimeService']> | null = null, offRender: (() => void) | undefined;
    const release = (mask: Mask) => {
        const { instance, original, own, wrapper, listener } = mask;
        instance.off('visibilityChange', listener);
        const ownsMethod = instance.setVisible === wrapper;
        if (ownsMethod) {
            if (own) Object.defineProperty(instance, 'setVisible', own);
            else delete (instance as unknown as { setVisible?: Component['setVisible'] }).setVisible;
        }
        for (const entry of mask.roots) entry.restore?.();
        if (!instance.isDisposed) {
            if (ownsMethod) original.call(instance, mask.desired, { emit: false });
            for (const entry of mask.roots) {
                if (entry.requested !== undefined || !mask.edited || !ownsMethod)
                    entry.root.visible = entry.requested ?? entry.visible;
            }
            scene.eventSystem?.invalidateInteractiveCache?.();
            scene.getRuntimeService('render')?.invalidate('dynamic-layer-visibility');
        }
        masks.delete(instance);
    };
    const apply = (instance: Component) => {
        const original = instance.setVisible, own = Object.getOwnPropertyDescriptor(instance, 'setVisible');
        const mask = { instance, original, own, desired: instance.visible !== false, edited: false, writing: false, refreshRequested: false, roots: rootsOf(instance) } as Mask;
        const remember = (visible: boolean) => {
            mask.desired = visible;
            mask.edited = true;
            for (const entry of mask.roots) entry.requested = undefined;
        };
        // 保留外部显隐意图，临时遮罩解除后再恢复。
        mask.wrapper = (visible = true, options = {}) => { remember(visible !== false); return hide(mask, options); };
        mask.listener = value => {
            remember(asRecord(value).visible !== false);
            if (mask.desired) hide(mask, { emit: false });
        };
        instance.setVisible = mask.wrapper;
        instance.on('visibilityChange', mask.listener);
        masks.set(instance, mask);
        original.call(instance, false, { emit: false });
        for (const entry of mask.roots) guardRoot(mask, entry, schedule);
    };
    const sync = () => {
        if (disposed) return;
        const nextRender = scene.getRuntimeService('render');
        if (render !== nextRender) { offRender?.(); render = nextRender; offRender = render?.onInvalidate?.((reason: string) => { if (reason === 'component-visibility' || reason === 'component-config') schedule(); }); }
        const filter = host.filter();
        if (!filter) { for (const mask of masks.values()) release(mask); return; }
        const manager = scene.componentManager, owned = host.ownership(), seen = new Set<Component>();
        const snapshot = asRecord(scene.getRuntimeService('readiness')?.getSnapshot());
        const types = new Map((Array.isArray(snapshot.components) ? snapshot.components : []).map(asRecord).map(item => [text(item.ref), text(item.type)]));
        const constructors = new Map<unknown, string | null>();
        for (const [name, constructor] of manager.registry) constructors.set(constructor, constructors.has(constructor) ? null : text(name));
        for (const [name, instance] of manager.components) {
            if (!instance || instance.isDisposed) continue;
            const config = asRecord(instance.config), id = text(config.id), key = text(name);
            if (owned.instances.has(instance) || id && owned.ids.has(id) || key && owned.names.has(key) || key.startsWith('__w3d_chunk__')) continue;
            seen.add(instance);
            const type = types.get(key) || constructors.get(instance.constructor) || '';
            const component: W3DComponent = { id: id || key, name: text(config.name || instance.name || name), type, config, visible: true, previewVisible: true, locked: true };
            const allowed = filter(component), mask = masks.get(instance);
            if (!allowed && !mask) apply(instance);
            else if (allowed && mask) release(mask);
            else if (!allowed && mask) {
                const roots = rootsOf(instance), prior = new Map(mask.roots.map(entry => [entry.root, entry]));
                mask.roots = roots.map(entry => {
                    const existing = prior.get(entry.root);
                    if (existing) { prior.delete(entry.root); return existing; }
                    guardRoot(mask, entry, schedule);
                    return entry;
                });
                for (const entry of prior.values()) {
                    entry.restore?.();
                    entry.root.visible = entry.requested ?? (mask.edited ? mask.desired : entry.visible);
                }
                const shown = roots.filter(item => item.visible);
                if (mask.refreshRequested || shown.length) {
                    mask.refreshRequested = false;
                    if (instance.visible !== false) { mask.desired = true; mask.edited = true; }
                    else if (!mask.edited) for (const item of shown) {
                        const entry = mask.roots.find(candidate => candidate.root === item.root);
                        if (entry) entry.visible = true;
                    }
                    hide(mask, { emit: false });
                    scene.eventSystem?.invalidateInteractiveCache?.();
                    scene.getRuntimeService('render')?.invalidate('dynamic-layer-visibility');
                }
            }
        }
        for (const mask of masks.values()) if (!seen.has(mask.instance)) release(mask);
    };
    const schedule = () => {
        if (queued || disposed) return;
        queued = true; queueMicrotask(() => { queued = false; if (!disposed) try { sync(); } catch (reason) { host.onError?.(reason instanceof Error ? reason.message : '动态组件显示层同步失败'); } });
    };
    const off = scene.getRuntimeService('readiness')?.subscribe(schedule);
    return { sync, dispose() { if (disposed) return; disposed = true; off?.(); offRender?.(); for (const mask of masks.values()) release(mask); } };
}
