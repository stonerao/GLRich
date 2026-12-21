import type { AssetScope } from '@w3d/contracts';
import type { ProjectSettings } from '../core/settings.js';
import { leftPanelTabs } from '../ui/layout/LeftPanel.js';
import { rightPanelTabs } from '../ui/layout/RightPanel.js';

export interface EditorPanelRequest { side?: string; tab?: string; panel?: string; section?: string }
export interface AssetLibraryRequest { category?: string; scope?: string; keyword?: string }
/** 显式采集当前相机与趋势数据，默认仍读取稳定的作者快照。 */
export interface ProjectSerializationOptions { includeRuntime?: boolean }
export type EditorKeyboardEvent = Pick<KeyboardEvent, 'key' | 'target' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey' | 'defaultPrevented' | 'preventDefault'>;
export type EditorUICommand =
    | { type: 'open_ai_assistant' | 'save_project' | 'export_project' | 'project_exported' | 'import_project' | 'reload_project' | 'preview_project' | 'close_editor' | 'open_release_center' | 'open_project_settings' | 'open_sdk_docs' }
    | { type: 'open_manager'; params: { manager: string } }
    | { type: 'apply_project_settings'; params: { settings: Partial<ProjectSettings> & { eventSystemEnabled?: boolean } } };
export interface EditorUICommandResult { accepted: true; awaitingInput?: true; filename?: string }
export const assetLibraryCategories = [['model', '模型'], ['splat', '高斯泼溅'], ['texture', '纹理'], ['hdr', 'HDR'], ['geojson', 'GeoJSON'], ['image', '图片']] as const;
export function editorPanelRequest(input: EditorPanelRequest) {
    const panel = input.panel || '', side = input.side || (['left', 'right'].includes(panel) ? panel : 'right');
    const tab = input.tab || input.section || (['left', 'right'].includes(panel) ? '' : panel);
    if (!['left', 'right'].includes(side)) throw new Error('无效的面板位置');
    if (tab && !(side === 'left' ? leftPanelTabs : [...rightPanelTabs, { value: 'ai' }]).some(item => item.value === tab)) throw new Error('无效的面板页签：' + tab);
    return { side: side as 'left' | 'right', tab };
}
export function assetLibraryRequest(input: AssetLibraryRequest) {
    const category = String(input.category || 'model').trim(), scope = String(input.scope || 'public').trim();
    if (!assetLibraryCategories.some(([value]) => value === category)) throw new Error('无效的资源分类');
    if (!['project', 'public', 'all'].includes(scope)) throw new Error('无效的资源范围');
    return { category, scope: scope as AssetScope, keyword: String(input.keyword || '').trim() };
}
