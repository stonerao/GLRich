import { asRecord } from './document.js';
import type { W3DProject } from './types.js';

export interface ProjectSettings { name: string; apiBaseUrl: string; indexedDB: { enabled: boolean; debug: boolean } }
export interface ProjectSettingsCommand { type: 'update_project_settings'; settings: Partial<ProjectSettings>; expected?: ProjectSettings }
export function projectSettings(project: W3DProject): ProjectSettings {
    const cache = asRecord(project.scene.indexedDB);
    return { name: project.name, apiBaseUrl: String(project.apiBaseUrl ?? ''), indexedDB: { enabled: cache.enabled === true, debug: cache.debug === true } };
}
export function updateProjectSettings(project: W3DProject, { settings, expected }: ProjectSettingsCommand): W3DProject {
    const current = projectSettings(project);
    if (expected && (current.name !== expected.name || current.apiBaseUrl !== expected.apiBaseUrl || current.indexedDB.enabled !== expected.indexedDB.enabled || current.indexedDB.debug !== expected.indexedDB.debug)) throw new Error('项目设置已变化，请重新打开后修改');
    const cache = settings.indexedDB;
    return { ...project, ...(settings.name !== undefined ? { name: settings.name } : {}), ...(settings.apiBaseUrl !== undefined ? { apiBaseUrl: settings.apiBaseUrl } : {}),
        ...(cache ? { scene: { ...project.scene, indexedDB: { ...asRecord(project.scene.indexedDB), enabled: cache.enabled, debug: cache.enabled && cache.debug, cacheTypes: ['model'] } } } : {}) };
}
