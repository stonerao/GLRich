import { asRecord, freezeDocument, mergeConfig, normalizeW3DProject } from './document.js';
import type { Config, W3DProject } from './types.js';

export interface ReplaceProjectCommand { type: 'replace_project'; projectData: unknown; expected?: W3DProject }
export interface ProjectJSONExport { filename: string; contents: string }
export function parseProjectJSON(text: string): unknown {
    try { return JSON.parse(text.replace(/^\uFEFF/, '')); }
    catch (reason) { throw new Error('工程 JSON 无法解析：' + (reason instanceof Error ? reason.message : '格式错误')); }
}
export function importedProject(value: unknown): W3DProject {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('工程 JSON 必须是对象');
    const data = value as Config;
    const record = (item: unknown) => item !== null && typeof item === 'object' && !Array.isArray(item);
    if (!Array.isArray(data.components) && !record(data.scene) && !record(data.sceneConfig)) throw new Error('文件不包含工程场景或组件列表');
    if (data.components !== undefined && !Array.isArray(data.components)) throw new Error('工程组件列表必须是数组');
    for (const key of ['scene', 'sceneConfig']) if (data[key] !== undefined && !record(data[key])) throw new Error('工程场景配置必须是对象');
    const ids = new Set<string>(), names = new Set<string>();
    for (const item of (data.components ?? []) as unknown[]) {
        const row = asRecord(item);
        if (['id', 'name', 'type'].some(key => typeof row[key] !== 'string' || !(row[key] as string).trim())) throw new Error('组件必须包含有效的 id、name 和 type');
        if (ids.has(row.id as string) || names.has(row.name as string)) throw new Error('工程组件 ID 或名称重复');
        if (row.config !== undefined && !record(row.config)) throw new Error('组件配置必须是对象');
        ids.add(row.id as string); names.add(row.name as string);
    }
    const project = normalizeW3DProject(data);
    const cameraControls = new Set(['FlyControls', 'FirstPersonControls', 'CameraTour']);
    const enabled = project.components.filter(item => cameraControls.has(item.type) && item.config.enabled !== false);
    if (enabled.length < 2) return project;
    // 沿用旧反序列化规则：互斥相机控制只保留最后一个启用项，组件本身不删除。
    const keep = enabled[enabled.length - 1].id;
    return freezeDocument({ ...project, components: project.components.map(item => cameraControls.has(item.type) && item.id !== keep ? { ...item, config: { ...item.config, enabled: false } } : item) });
}
export function replaceProject(project: W3DProject, command: ReplaceProjectCommand): W3DProject {
    if (command.expected && project !== command.expected) throw new Error('读取文件期间工程已变化，请重新导入');
    return importedProject(command.projectData);
}
export function createProjectJSONExport(project: W3DProject, camera?: Config | null, time = Date.now()): ProjectJSONExport {
    const data = { ...project, savedAt: new Date(time).toISOString(), ...(camera ? { scene: mergeConfig(project.scene, camera) } : {}) };
    return { filename: `${project.name}_${time}.json`, contents: JSON.stringify(data, null, 2) };
}
