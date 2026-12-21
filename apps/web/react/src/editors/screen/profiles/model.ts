import { findComponentById, record, resolutionProfiles, type DataRecord, type ScreenSession } from '@w3d/screen-core';
import { patchProfileComponentOverride } from '@w3d/screen-core/author-layers';
import { profilePresets } from './presets';

export const baseProfileKey = '__editor_base__';
export { resolutionProfiles, type ResolutionProfile } from '@w3d/screen-core';
export { profilePresets };
export { activeResolutionProfiles as availableProfiles } from '@w3d/screen-core';

export function editResolutionProfile(session: ScreenSession, key: string, label: string, update: (profile: DataRecord) => void, targetIds: readonly string[] = []) {
    return session.execute({ label }, document => {
        const profiles = document.editCanvasConfig.responsiveProfiles;
        const profile = Array.isArray(profiles) && profiles.find(item => record(item).key === key);
        if (!profile) throw new Error('分辨率档案已删除，请重新选择');
        update(profile);
    }, targetIds);
}
export function addResolutionProfile(session: ScreenSession, preset?: typeof profilePresets[number]) {
    return session.execute({ label: '添加分辨率档案' }, document => {
        const canvas = document.editCanvasConfig;
        const next = preset ?? { name: `${canvas.width} × ${canvas.height}`, width: canvas.width, height: canvas.height, previewScaleType: String(canvas.previewScaleType || 'fit') };
        if (resolutionProfiles(document).some(profile => profile.width === next.width && profile.height === next.height)) throw new Error('相同分辨率档案已存在');
        const profiles = Array.isArray(canvas.responsiveProfiles) ? canvas.responsiveProfiles : [];
        canvas.responsiveProfiles = [...profiles, { ...next, key: crypto.randomUUID(), componentOverrides: {} }];
    });
}
export function setResolutionOverride(session: ScreenSession, profileKey: string, componentId: string, patch: DataRecord | null) {
    const label = patch === null ? '清除组件档案覆写' : '修改档案组件覆写';
    return editResolutionProfile(session, profileKey, label, profile => patchProfileComponentOverride(profile, componentId, patch), [componentId]);
}
export function copyBaseOverride(session: ScreenSession, profileKey: string, componentId: string) {
    const component = findComponentById(session.getSnapshot().document, componentId);
    if (!component) throw new Error('组件已删除');
    const { x, y, w, h } = component.attr;
    return setResolutionOverride(session, profileKey, componentId, { x, y, w, h, hide: Boolean(record(component.status).hide) });
}
