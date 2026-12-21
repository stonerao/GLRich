import { record, pruneComponentOverrides, walkComponents, type DataRecord, type ScreenComponent, type ScreenDocument } from '@w3d/screen-core';
import { previewDocument } from '../preview/layout';
import { availableProfiles, baseProfileKey } from './model';
import { writeProfileProjection } from './projection';

function mergeChanges(target: DataRecord, before: DataRecord, after: DataRecord, excluded: readonly string[] = []) {
    for (const field of new Set([...Object.keys(before), ...Object.keys(after)])) {
        if (excluded.includes(field) || JSON.stringify(before[field]) === JSON.stringify(after[field])) continue;
        if (field in after) target[field] = structuredClone(after[field]);
        else delete target[field];
    }
}

export function applyResolutionCommit(document: ScreenDocument, key: string, update: (view: ScreenDocument) => void) {
    const originals = new Map([...walkComponents(document.componentList)].map(component => [component.id, component]));
    if (key === baseProfileKey) update(document);
    else {
        const profile = availableProfiles(document).find(profile => profile.key === key);
        if (!profile) throw new Error('当前档案已停用或删除，请重新生成计划');
        const before = previewDocument(document, profile), desired = structuredClone(before);
        const beforeComponents = new Map([...walkComponents(before.componentList)].map(component => [component.id, component]));
        update(desired);
        const added = new Set<string>();
        const construct = (component: ScreenComponent): ScreenComponent => {
            const original = originals.get(component.id), previous = beforeComponents.get(component.id);
            if (!original || !previous) {
                added.add(component.id);
                const next = structuredClone(component);
                if (component.groupList) next.groupList = component.groupList.map(construct);
                if (component.childrenList) next.childrenList = component.childrenList.map(construct);
                return next;
            }
            const next = structuredClone(original);
            mergeChanges(next, previous, component, ['attr', 'status', 'groupList', 'childrenList']);
            mergeChanges(next.attr, previous.attr, component.attr, ['x', 'y', 'w', 'h']);
            const status = { ...record(original.status) };
            mergeChanges(status, record(previous.status), record(component.status), ['hide']);
            if (original.status !== undefined || Object.keys(status).length) next.status = status;
            for (const field of ['groupList', 'childrenList'] as const) {
                if (component[field]) next[field] = component[field].map(construct);
                else delete next[field];
            }
            return next;
        };
        document.componentList = desired.componentList.map(construct);
        mergeChanges(document, before, desired, ['componentList', 'editCanvasConfig']);
        // 档案提交保留母版尺寸、页面归属与现有档案目录。
        mergeChanges(document.editCanvasConfig, before.editCanvasConfig, desired.editCanvasConfig, ['width', 'height', 'projectId', 'pageUid', 'responsiveEnabled', 'responsiveProfiles']);
        const profiles = document.editCanvasConfig.responsiveProfiles as DataRecord[];
        const current = profiles.find(item => record(item).key === key)!;
        current.width = desired.editCanvasConfig.width;
        current.height = desired.editCanvasConfig.height;
        if (added.size) writeProfileProjection(document, key, desired, new Set(), added);
        writeProfileProjection(document, key, desired);
    }
    const retained = new Set([...walkComponents(document.componentList)].map(component => component.id));
    pruneComponentOverrides(document, new Set([...originals.keys()].filter(id => !retained.has(id))));
}
