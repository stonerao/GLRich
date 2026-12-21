import { pruneComponentOverrides } from './operations.js';
import { resolveResponsiveRect } from './responsive.js';
import { invertResponsiveRect } from './responsive-edit.js';
import { walkComponents } from './serialization.js';
import { containerResponsiveInsets, locateComponents, record } from './tree.js';
import type { DataRecord, ScreenComponent, ScreenDocument } from './types.js';
import { childLayout, effectivePosition, type ChildLayout } from './layout.js';

interface PreviewSize { width: number; height: number }
export interface ResolutionProfile extends DataRecord { key: string; name: string; width: number; height: number }

export function resolutionProfiles(document: ScreenDocument): ResolutionProfile[] {
    const profiles = document.editCanvasConfig.responsiveProfiles;
    return Array.isArray(profiles) ? profiles.map(record).filter(profile => typeof profile.key === 'string' && profile.key).map(profile => ({
        ...profile, key: String(profile.key), name: String(profile.name || `${profile.width} × ${profile.height}`), width: Number(profile.width), height: Number(profile.height)
    })) : [];
}

export function previewDocument(source: ScreenDocument, profile: DataRecord | null) {
    const base = source.editCanvasConfig;
    const target = profile
        ? { width: Number(profile.width), height: Number(profile.height) }
        : base;
    const overrides = record(profile?.componentOverrides);
    const project = (
        components: ScreenComponent[],
        baseSize: PreviewSize,
        targetSize: PreviewSize,
        layout: ChildLayout,
        grouped = false
    ): ScreenComponent[] =>
        components.map((component) => {
            const override = record(overrides[component.id]),
                attr = { ...component.attr };
            const absolute = effectivePosition(component, layout, grouped) === 'absolute';
            if (absolute) for (const key of ['x', 'y', 'w', 'h'] as const)
                if (typeof override[key] === 'number') attr[key] = override[key];
            const rect = absolute ? resolveResponsiveRect(
                attr,
                component.responsive as Parameters<typeof resolveResponsiveRect>[1],
                baseSize,
                targetSize
            ) : attr;
            const result: ScreenComponent = {
                ...component,
                attr: { ...attr, ...rect },
                status: {
                    ...record(component.status),
                    ...(typeof override.hide === 'boolean' ? { hide: override.hide } : {})
                }
            };
            if (component.groupList)
                result.groupList = project(
                    component.groupList,
                    { width: component.attr.w, height: component.attr.h },
                    { width: rect.w, height: rect.h },
                    'free',
                    true
                );
            if (component.childrenList) {
                const inset = containerResponsiveInsets(component);
                const body = (size: { w: number; h: number }) => ({
                    width: Math.max(1, size.w - inset.left - inset.right),
                    height: Math.max(1, size.h - inset.top - inset.bottom)
                });
                result.childrenList = project(
                    component.childrenList,
                    body(component.attr),
                    body(rect),
                    childLayout(base, component)
                );
            }
            return result;
        });
    return {
        ...source,
        editCanvasConfig: {
            ...base,
            ...target,
            previewScaleType: profile?.previewScaleType || base.previewScaleType
        },
        componentList: project(source.componentList, base, target, childLayout(base))
    };
}

export function projectableProfiles(document: ScreenDocument) {
    return resolutionProfiles(document).filter(profile => Number.isFinite(profile.width) && Number.isFinite(profile.height) && profile.width > 0 && profile.height > 0);
}

export function activeResolutionProfiles(document: ScreenDocument) {
    return document.editCanvasConfig.responsiveEnabled ? projectableProfiles(document) : [];
}

export function patchProfileComponentOverride(profile: DataRecord, componentId: string, patch: DataRecord | null) {
    const overrides = { ...record(profile.componentOverrides) };
    if (patch) {
        const next = { ...record(Object.hasOwn(overrides, componentId) ? overrides[componentId] : undefined) };
        for (const [key, value] of Object.entries(patch)) {
            if (value === null || value === undefined) delete next[key];
            else next[key] = value;
        }
        if (Object.keys(next).length) {
            profile.componentOverrides = { ...overrides, [componentId]: next };
            return;
        }
    }
    if (Object.hasOwn(overrides, componentId)) {
        delete overrides[componentId];
        profile.componentOverrides = overrides;
    }
}

export function editResolutionGeometry(document: ScreenDocument, profile: ResolutionProfile | undefined, update: (view: ScreenDocument) => void) {
    if (!profile) { update(document); return; }
    const view = structuredClone(previewDocument(document, profile));
    update(view);
    writeProfileProjection(document, profile.key, view);
}

// 共享树变化后，按各档案目标画面重新计算局部覆写。新增树可直接归一成母版几何。
export function writeProfileProjection(document: ScreenDocument, key: string, desired: ScreenDocument,
    explicitHide: ReadonlySet<string> = new Set(), canonicalIds?: ReadonlySet<string>) {
    const profile = projectableProfiles(document).find(profile => profile.key === key);
    if (!profile) throw new Error('分辨率档案已删除');
    const originals = new Map(locateComponents(document).map(location => [location.component.id, location]));
    const previous = new Map([...walkComponents(previewDocument(document, profile).componentList)].map(component => [component.id, component]));
    const projected = new Map([...walkComponents(desired.componentList)].map(component => [component.id, component]));
    const overrides = { ...record(profile.componentOverrides) };
    let changed = false;
    for (const component of walkComponents(desired.componentList)) {
        if (canonicalIds && !canonicalIds.has(component.id)) continue;
        const old = previous.get(component.id)!, location = originals.get(component.id)!;
        const saved = record(overrides[component.id]), patch = { ...saved };
        const parent = location.parent, targetParent = parent && projected.get(parent.id)!;
        const previousParent = parent && previous.get(parent.id)!;
        const parentSizeChanged = targetParent && previousParent && (targetParent.attr.w !== previousParent.attr.w || targetParent.attr.h !== previousParent.attr.h);
        if (location.position === 'absolute' && (canonicalIds || parentSizeChanged || ['x', 'y', 'w', 'h'].some(field => old.attr[field] !== component.attr[field]))) {
            const original = location.component, raw = { ...original.attr };
            for (const field of ['x', 'y', 'w', 'h'] as const) if (typeof saved[field] === 'number') raw[field] = saved[field];
            const inset = parent?.childrenList ? containerResponsiveInsets(parent) : { left: 0, right: 0, top: 0, bottom: 0 };
            const base = parent ? { width: Math.max(1, parent.attr.w - inset.left - inset.right), height: Math.max(1, parent.attr.h - inset.top - inset.bottom) } : document.editCanvasConfig;
            const target = targetParent ? { width: Math.max(1, targetParent.attr.w - inset.left - inset.right), height: Math.max(1, targetParent.attr.h - inset.top - inset.bottom) } : profile;
            const next = invertResponsiveRect(raw, original.responsive as Parameters<typeof invertResponsiveRect>[1], base, target, component.attr);
            for (const field of ['x', 'y', 'w', 'h'] as const) {
                if (canonicalIds) original.attr[field] = next[field];
                else if (next[field] !== raw[field]) patch[field] = next[field];
            }
        }
        if (!canonicalIds && (explicitHide.has(component.id) || record(old.status).hide !== record(component.status).hide)) patch.hide = Boolean(record(component.status).hide);
        if (Object.keys(patch).some(field => patch[field] !== saved[field])) { overrides[component.id] = patch; changed = true; }
    }
    const profiles = document.editCanvasConfig.responsiveProfiles as DataRecord[];
    if (changed) profiles.find(item => record(item).key === key)!.componentOverrides = overrides;
}

export function applySharedStructure<T>(document: ScreenDocument, update: (document: ScreenDocument, profileKey?: string) => T): T {
    const beforeIds = new Set([...walkComponents(document.componentList)].map(component => component.id));
    const views = projectableProfiles(document).map(profile => ({ key: profile.key, document: structuredClone(previewDocument(document, profile)) }));
    const selection = update(document);
    for (const view of views) {
        update(view.document, view.key);
        writeProfileProjection(document, view.key, view.document);
    }
    const retained = new Set([...walkComponents(document.componentList)].map(component => component.id));
    pruneComponentOverrides(document, new Set([...beforeIds].filter(id => !retained.has(id))));
    return selection;
}
