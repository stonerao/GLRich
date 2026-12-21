import { alignComponents, applySharedStructure, distributeComponents, editResolutionGeometry, freezeDocument, groupComponents,
    moveComponents, pasteComponents, placeComponents, placeLayoutItems, removeComponentTrees,
    record, reorderComponents, reparentComponents, selectionRoots, setComponentRects, setComponentsStatus,
    ungroupComponents, walkComponents,
    type Alignment, type CommandInfo, type ContainerViewport, type DataRecord, type ScreenClipboard, type ScreenDocument, type ScreenSession, type ScreenSnapshot
} from '@w3d/screen-core';
import { previewDocument } from '../preview/layout';
import { availableProfiles, baseProfileKey } from './model';
import { projectableProfiles, writeProfileProjection } from './projection';
import { applyResolutionCommit } from './commit';
import { copyWithNavigationGeometry, withNavigationGeometry } from '@w3d/screen-core';
import { insertLibraryComponent } from '../library/placement';

const clipboardSnapshots = new WeakMap<ScreenClipboard, { source: ScreenClipboard; profiles: Map<string, ScreenClipboard>; overrides: Map<string, DataRecord> }>();
export type ResolutionSession = ScreenSession & { projectDocument(document: ScreenDocument): ScreenDocument | null };
export function projectSessionDocument(session: ScreenSession, document: ScreenDocument): ScreenDocument | null {
    const project = (session as Partial<ResolutionSession>).projectDocument;
    return project ? project(document) : document;
}

export function createResolutionSession(source: ScreenSession, key: string, assertContext?: () => void, getViewports?: () => ReadonlyMap<string, ContainerViewport>): ResolutionSession {
    let cachedSource: ScreenSnapshot | undefined, cachedView: ScreenSnapshot;
    let cachedDocument: ScreenDocument, cachedAuthor: ScreenDocument | undefined;
    const currentProfile = (document: ScreenDocument) => {
        if (key === baseProfileKey) return undefined;
        const profile = availableProfiles(document).find(profile => profile.key === key);
        if (!profile) throw new Error('当前档案已停用或删除，请重新选择');
        return profile;
    };
    const activeViewports = (profileKey: string | undefined, viewports?: ReadonlyMap<string, ContainerViewport>) => {
        if (key === baseProfileKey ? profileKey === undefined : profileKey === key) return viewports;
        const hidden = [...viewports || []].filter(([, value]) => value.hiddenFromLayout?.length).map(([id, value]) => [id, {
            w: 0, h: 0, scrollLeft: 0, scrollTop: 0, layoutOnly: true, hiddenFromLayout: value.hiddenFromLayout
        }] as const);
        return hidden.length ? new Map(hidden) : undefined;
    };
    const getSnapshot = () => {
        const snapshot = source.getSnapshot();
        if (key === baseProfileKey) return snapshot;
        if (snapshot !== cachedSource) {
            if (cachedAuthor !== snapshot.document) {
                const profile = availableProfiles(snapshot.document).find(profile => profile.key === key);
                cachedAuthor = snapshot.document;
                cachedDocument = profile ? freezeDocument(previewDocument(snapshot.document, profile)) : snapshot.document;
            }
            cachedSource = snapshot;
            cachedView = Object.freeze({ ...snapshot, document: cachedDocument });
        }
        return cachedView;
    };
    const updateGeometry = (document: ScreenDocument, update: (view: ScreenDocument) => void) => {
        editResolutionGeometry(document, currentProfile(document), update);
    };
    const edit = (info: CommandInfo, ids: readonly string[], update: (view: ScreenDocument) => void) =>
        source.execute(info, document => updateGeometry(document, update), ids);

    // 共享结构只提交一次。各档案重放同一结构操作，再反解各自局部覆盖。
    const shared = (info: CommandInfo, ids: readonly string[],
        update: (document: ScreenDocument, profileKey?: string) => void | readonly string[],
        prepare?: (document: ScreenDocument) => void) => source.execute(info, document => {
        currentProfile(document);
        prepare?.(document);
        return applySharedStructure(document, update);
    }, ids);
    return {
        ...source, getSnapshot,
        projectDocument(document) {
            if (key === baseProfileKey) return document;
            const profile = availableProfiles(document).find(item => item.key === key);
            return profile ? previewDocument(document, profile) : null;
        },
        commit(info, expectedRevision, update) {
            assertContext?.();
            return source.commit(info, expectedRevision, document => applyResolutionCommit(document, key, update));
        },
        previewChange(info, update) {
            assertContext?.();
            const author = source.previewChange(info, document => applyResolutionCommit(document, key, update));
            const profile = currentProfile(author);
            return profile ? freezeDocument(previewDocument(author, profile)) : author;
        },
        setRects(rects, info = { label: '调整组件位置和大小' }, parentId, viewports) {
            const ids = Object.keys(rects), currentViewports = viewports ?? getViewports?.();
            if (key === baseProfileKey && parentId === undefined) return source.setRects(rects, info, parentId, currentViewports);
            const update = (document: ScreenDocument) => withNavigationGeometry(document, currentViewports, () => setComponentRects(document, rects));
            if (parentId === undefined) return edit(info, ids, update);
            return shared(info, ids, (document, profileKey) => {
                const current = activeViewports(profileKey, currentViewports);
                return withNavigationGeometry(document, current, () => reparentComponents(document, ids, parentId, current));
            }, document => updateGeometry(document, update));
        },
        move(ids, x, y, info = { label: '移动组件' }, viewports) {
            const current = viewports ?? getViewports?.();
            if (key === baseProfileKey) return source.move(ids, x, y, info, current);
            return edit(info, ids, document => withNavigationGeometry(document, current, () => moveComponents(document, ids, x, y, current)));
        },
        align(ids: readonly string[], alignment: Alignment, toCanvas = false, viewports) { const current = viewports ?? getViewports?.(); return edit({ label: '对齐组件' }, ids, document => withNavigationGeometry(document, current, () => alignComponents(document, ids, alignment, toCanvas, current))); },
        distribute(ids, axis, viewports) { const current = viewports ?? getViewports?.(); return edit({ label: '等距分布组件' }, ids, document => withNavigationGeometry(document, current, () => distributeComponents(document, ids, axis, current))); },
        group(ids, groupId, container = false) {
            const viewports = getViewports?.();
            return shared({ label: container ? '创建容器' : '组合组件' }, ids, (document, profileKey) => withNavigationGeometry(document, activeViewports(profileKey, viewports), () => groupComponents(document, ids, groupId, container)));
        },
        ungroup(ids) {
            const viewports = getViewports?.();
            return shared({ label: '解除组合' }, ids, (document, profileKey) => { const current = activeViewports(profileKey, viewports); return withNavigationGeometry(document, current, () => ungroupComponents(document, ids, current)); });
        },
        reparent(ids, parentId) {
            const viewports = getViewports?.();
            return shared({ label: parentId ? '移入容器' : '移出容器' }, ids, (document, profileKey) => { const current = activeViewports(profileKey, viewports); return withNavigationGeometry(document, current, () => reparentComponents(document, ids, parentId, current)); });
        },
        place(ids, targetId, position) {
            const viewports = getViewports?.();
            return shared({ label: '移动图层' }, ids, (document, profileKey) => { const current = activeViewports(profileKey, viewports); return withNavigationGeometry(document, current, () => placeComponents(document, ids, targetId, position, current)); });
        },
        placeLayout(ids, placement, info = { label: '移动布局组件' }) {
            return shared(info, ids, (document, profileKey) => {
                const measured = (key === baseProfileKey ? undefined : key) === profileKey;
                placeLayoutItems(document, ids, measured ? placement : { ...placement, rects: undefined });
            });
        },
        reorder(ids, order) { return shared({ label: '调整图层顺序' }, ids, document => reorderComponents(document, ids, order)); },
        setStatus(ids, patch) {
            return source.execute({ label: '修改图层状态' }, document => {
                const profile = currentProfile(document);
                if (!profile) { setComponentsStatus(document, ids, patch); return; }
                const { hide, ...common } = patch;
                if (Object.keys(common).length) setComponentsStatus(document, ids, common);
                if ('hide' in patch) {
                    const view = structuredClone(previewDocument(document, profile));
                    setComponentsStatus(view, ids, { hide });
                    writeProfileProjection(document, key, view, new Set(selectionRoots(view, ids).map(location => location.component.id)));
                }
            }, ids);
        },
        removeComponents(ids, info = { label: '删除组件' }) {
            return shared(info, ids, document => removeComponentTrees(document, ids));
        },
        addComponent(component, info = { label: '添加组件' }, parentId, viewports) {
            return source.execute(info, document => {
                const profile = currentProfile(document);
                const currentViewports = viewports ?? getViewports?.();
                const desired = profile && structuredClone(previewDocument(document, profile));
                if (desired) withNavigationGeometry(desired, currentViewports, () => insertLibraryComponent(desired, component, parentId, currentViewports));
                const baseViewports = activeViewports(undefined, currentViewports);
                withNavigationGeometry(document, baseViewports, () => insertLibraryComponent(document, component, parentId, baseViewports));
                if (desired) writeProfileProjection(document, key, desired, new Set(), new Set([...walkComponents([component])].map(item => item.id)));
            }, [component.id]);
        },
        copy(ids = source.getSnapshot().selection, viewports) {
            const document = source.getSnapshot().document;
            currentProfile(document);
            const currentViewports = viewports ?? getViewports?.();
            const original = copyWithNavigationGeometry(document, ids, activeViewports(undefined, currentViewports));
            const available = projectableProfiles(document), copiedIds = new Set([...walkComponents(original.components)].map(component => component.id));
            const profiles = new Map(available.map(profile => [profile.key, copyWithNavigationGeometry(previewDocument(document, profile), ids, activeViewports(profile.key, currentViewports))]));
            const overrides = new Map(available.map(profile => [profile.key, structuredClone(Object.fromEntries(Object.entries(record(profile.componentOverrides)).filter(([id]) => copiedIds.has(id))))]));
            const clipboard = key === baseProfileKey ? original : profiles.get(key)!;
            clipboardSnapshots.set(clipboard, { source: original, profiles, overrides });
            return clipboard;
        },
        paste(clipboard, createId, target, viewports) {
            const snapshot = clipboardSnapshots.get(clipboard), original = snapshot?.source ?? clipboard;
            const currentViewports = viewports ?? getViewports?.();
            const generated: string[] = [];
            return shared({ label: '粘贴组件' }, [], (document, profileKey) => {
                let cursor = 0;
                const allocate = profileKey ? () => generated[cursor++]! : () => { const id = createId(); generated.push(id); return id; };
                let content = original;
                if (profileKey) {
                    const profile = projectableProfiles(source.getSnapshot().document).find(profile => profile.key === profileKey)!;
                    content = snapshot?.profiles.get(profileKey) ?? copyWithNavigationGeometry(previewDocument({ ...source.getSnapshot().document, componentList: original.components }, profile), original.components.map(component => component.id));
                }
                const current = activeViewports(profileKey, currentViewports);
                const selected = withNavigationGeometry(document, current, () => pasteComponents(document, content, allocate, target, current));
                if (!profileKey && snapshot && Array.isArray(document.editCanvasConfig.responsiveProfiles)) {
                    const originals = [...walkComponents(original.components)];
                    for (const entry of document.editCanvasConfig.responsiveProfiles) {
                        const profile = record(entry), saved = snapshot.overrides.get(String(profile.key));
                        if (!saved || !Object.keys(saved).length) continue;
                        const values = { ...record(profile.componentOverrides) };
                        originals.forEach((component, index) => { if (component.id in saved) values[generated[index]] = structuredClone(saved[component.id]); });
                        profile.componentOverrides = values;
                    }
                }
                return selected;
            });
        }
    };
}
