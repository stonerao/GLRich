import { record, type DataRecord } from '@w3d/screen-core';

export function readSceneBackground(projectData: unknown) {
    const background = record(record(record(projectData).scene).background), type = String(background.type || '').toLowerCase();
    return { background, transparent: type === 'transparent' || type === 'none' || background.transparent === true };
}

export function sceneWrapperBackground(projectData: unknown, fallback: unknown) {
    const { background, transparent } = readSceneBackground(projectData);
    return transparent ? 'transparent' : String(background.color || fallback || '#1e1e1e');
}

export function changeSceneBackground(projectData: unknown, change: { transparent: boolean } | { color: string }): DataRecord {
    const project = record(projectData), scene = record(project.scene), background = { ...record(scene.background) };
    if ('transparent' in change && change.transparent) {
        background.type = 'transparent';
        background.transparent = true;
        return { ...project, scene: { ...scene, background, renderer: { ...record(scene.renderer), alpha: true } } };
    }
    background.type = 'color';
    delete background.transparent;
    background.color = 'color' in change ? change.color : background.color || '#1e1e1e';
    return { ...project, scene: { ...scene, background } };
}
