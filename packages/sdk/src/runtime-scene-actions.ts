import type { Scene } from '@w3d/engine';
import type { W3DActionHandlers } from '@w3d/agent';
import type { RuntimeActionOptions } from './runtime-actions.js';

export type RuntimeSceneRequest =
    | { type: 'update_scene_config'; section: string; config: Record<string, unknown> }
    | { type: 'update_background'; config: Record<string, unknown> }
    | { type: 'toggle_grid'; enabled: boolean }
    | { type: 'update_renderer'; config: Record<string, unknown> };

const copy = (value: unknown) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('场景配置必须为对象');
    return structuredClone(value) as Record<string, unknown>;
};

export function createRuntimeSceneHandlers(scene: Scene, options: RuntimeActionOptions): W3DActionHandlers {
    const authorize = async (request: RuntimeSceneRequest) => options.authorizeMutation?.(structuredClone(request)) === true;
    const ensureScene = () => scene.isInitialized ? null : { success: false, message: '场景尚未初始化' };

    const updateSection = async (section: string, config: Record<string, unknown>) => {
        const unavailable = ensureScene();
        if (unavailable) return unavailable;
        if (!await authorize({ type: 'update_scene_config', section, config })) return { success: false, message: '宿主未授权场景配置变更' };
        const target = section === 'renderer' ? scene.renderer
            : section === 'camera' ? scene.camera
                : section === 'controls' ? scene.controls : scene.light;
        if (!target || typeof target.updateConfig !== 'function') return { success: false, message: `场景不支持更新 ${section}` };
        target.updateConfig(config);
        return { success: true, data: scene.getConfig() };
    };

    const updateBackground = async (config: Record<string, unknown>) => {
        const unavailable = ensureScene();
        if (unavailable) return unavailable;
        if (!await authorize({ type: 'update_background', config })) return { success: false, message: '宿主未授权背景变更' };
        const runtimeScene = scene as unknown as { _updateBackground?: (value: Record<string, unknown>) => void };
        if (typeof runtimeScene._updateBackground !== 'function') return { success: false, message: '场景不支持背景更新' };
        runtimeScene._updateBackground(config);
        return { success: true, data: scene.getConfig() };
    };

    const updateGrid = async (value: unknown) => {
        if (typeof value !== 'boolean') return { success: false, message: 'enabled 必须为 boolean' };
        const unavailable = ensureScene();
        if (unavailable) return unavailable;
        if (!await authorize({ type: 'toggle_grid', enabled: value })) return { success: false, message: '宿主未授权网格变更' };
        const implementation = scene.componentManager.registry.get('GridHelper');
        const grids = implementation
            ? scene.componentManager.getAll().filter((component) => component.constructor === implementation)
            : [];
        if (!grids.length) return { success: false, message: '当前场景没有已注册的 GridHelper' };
        grids.forEach((grid) => grid.setVisible(value));
        return { success: true, data: { enabled: value, count: grids.length } };
    };

    return {
        update_scene_config: async ({ section, config = {} }) => {
            if (typeof section !== 'string' || !section.trim()) return { success: false, message: 'section 必须为字符串' };
            let patch;
            try { patch = copy(config); } catch (error) { return { success: false, message: error instanceof Error ? error.message : String(error) }; }
            if (section === 'background') return updateBackground(patch);
            if (section === 'helpers') {
                const grid = patch.grid;
                if (grid && typeof grid === 'object' && !Array.isArray(grid) && 'enabled' in grid) return updateGrid(grid.enabled);
                return { success: false, message: 'helpers 只支持 grid.enabled' };
            }
            if (section === 'performance') {
                const unavailable = ensureScene();
                if (unavailable) return unavailable;
                if (!await authorize({ type: 'update_scene_config', section, config: patch })) return { success: false, message: '宿主未授权场景配置变更' };
                scene.updatePerformanceConfig(patch);
                return { success: true, data: scene.getPerformanceConfig() };
            }
            if (!['renderer', 'camera', 'controls', 'lighting'].includes(section)) return { success: false, message: `不支持的场景配置区段: ${section}` };
            return updateSection(section === 'lighting' ? 'light' : section, patch);
        },
        update_background: async (config = {}) => {
            try { return updateBackground(copy(config)); } catch (error) { return { success: false, message: error instanceof Error ? error.message : String(error) }; }
        },
        toggle_grid: ({ enabled }) => updateGrid(enabled),
        update_renderer: async ({ shadowEnabled, ...config }) => {
            const patch = copy(config);
            if (shadowEnabled !== undefined) patch.shadowMap = { ...(patch.shadowMap as Record<string, unknown> || {}), enabled: shadowEnabled };
            return updateSection('renderer', patch);
        }
    };
}
