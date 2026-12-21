import { resolveSceneControl } from '@w3d/contracts';
import { asRecord, createDocumentComponent, type W3DSession } from '../core/index.js';
import type { W3DEditorHandle } from '../ui/Editor.js';

export type W3DEditorCommandHandles = Partial<Pick<W3DEditorHandle, 'executeUICommand' | 'getLoadedAssets' | 'callComponentMethod' | 'openPanel' | 'openAssetLibrary' | 'waitComponentReady' | 'openSceneAssetPicker' | 'openComponentAssetPicker' | 'closeComponentAssetPicker' | 'openComponentEditorSection' | 'openModelBakedLighting' | 'openManager'>>;
const projectShortcuts = [
    { type: 'save_project', aliases: ['保存', '保存项目', '保存工程'], message: '工程已保存。' },
    { type: 'export_project', aliases: ['导出项目', '导出 JSON', '下载项目'], message: '已导出工程 JSON。' },
    { type: 'import_project', aliases: ['导入项目', '导入 JSON'], message: '已请求导入工程，请完成确认和文件选择。' },
    { type: 'reload_project', aliases: ['重载项目', '重新加载项目'], message: '已请求重新加载工程，请完成未保存修改确认。' },
    { type: 'preview_project', aliases: ['预览项目', '运行预览', '查看预览'], message: '已请求预览当前工程。' },
    { type: 'close_editor', aliases: ['关闭编辑器', '关闭三维编辑器', '退出三维编辑器'], message: '已请求关闭编辑器，请完成未保存修改确认。' },
    { type: 'open_project_settings', aliases: ['打开项目设置', '显示项目设置'], message: '已打开项目设置。' },
    { type: 'open_release_center', aliases: ['版本管理', '发布项目', '发布中心'], message: '已打开版本与发布中心，请确认发布操作。' },
    { type: 'open_sdk_docs', aliases: ['SDK 文档', '三维文档', '组件文档'], message: '已打开三维 SDK 文档。' }
] as const;
export const W3D_EDITOR_SHORTCUTS = [
    { key: 'model', label: '添加模型', text: '添加一个模型加载器组件，选中新组件，并打开模型加载器的模型资源选择器' },
    { key: 'size', label: '设置模型大小', text: '选择当前的模型加载器组件，并打开模型加载器的尺寸适配配置，不要自动修改尺寸数值' },
    { key: 'hdr', label: '选择环境图(HDR)', text: '打开场景设置中的 HDR 环境图资源选择器' },
    { key: 'baked', label: '烘焙纹理配置', text: '打开当前模型加载器的烘焙纹理配置弹窗' }
] as const;
const normalized = (input: string) => input.replace(/[\s，,。.!！?？]/g, '').toLowerCase();
export function availableW3DShortcuts(handles: W3DEditorCommandHandles) {
    return W3D_EDITOR_SHORTCUTS.filter(item => item.key === 'model' ? handles.openComponentAssetPicker : item.key === 'size' ? handles.openComponentEditorSection : item.key === 'hdr' ? handles.openSceneAssetPicker : handles.openModelBakedLighting);
}
export function executeW3DEditorShortcut(session: W3DSession, handles: W3DEditorCommandHandles, input: string): string | Promise<string> | null {
    const snapshot = session.getSnapshot(), recipe = asRecord(snapshot.document.sceneRecipe), control = resolveSceneControl(input);
    if (control && recipe.namespace) {
        const targets = snapshot.document.components.filter(component => {
            const owner = asRecord(component.recipeOwner);
            return owner.namespace === recipe.namespace && owner.feature === control.feature;
        });
        if (targets.length > 1) throw new Error('场景功能关联了多个组件，请先检查配方配置');
        if (!targets.length) throw new Error('当前场景尚未配置该功能，请先生成对应场景功能');
        if (!handles.callComponentMethod) throw new Error('当前宿主未开放组件方法调用');
        return handles.callComponentMethod({ componentId: targets[0].id, methodName: control.method }, new AbortController().signal).then(result => {
            if (!result.targetCurrent) throw new Error('场景实例已变化，请核对当前画面后重试');
            if (result.data === false || asRecord(result.data).success === false) throw new Error(String(asRecord(result.data).message || '当前运行状态不支持该操作'));
            return `${control.label}已执行`;
        });
    }
    const project = projectShortcuts.find(item => item.aliases.some(alias => normalized(alias) === normalized(input)));
    if (project) {
        if (!handles.executeUICommand) throw new Error('当前宿主未开放此三维操作');
        return handles.executeUICommand({ type: project.type }).then(() => project.message);
    }
    const text = normalized(input), shortcut = W3D_EDITOR_SHORTCUTS.find(item => normalized(item.label) === text || normalized(item.text) === text);
    if (!shortcut) return null;
    if (!availableW3DShortcuts(handles).includes(shortcut)) throw new Error('当前宿主未开放此三维操作');
    if (shortcut.key === 'model') {
        const component = createDocumentComponent('ModelLoader', session.getSnapshot().document.components);
        session.execute({ type: 'add_component', component });
        try { handles.openComponentAssetPicker!({ componentId: component.id, field: 'url', category: 'model', scope: 'project' }); }
        catch (reason) { return `已添加并选中“${component.name}”，资源选择器未打开：${reason instanceof Error ? reason.message : '请重试打开资源选择器'}`; }
        return `已添加并选中“${component.name}”，请选择模型资源并确认。`;
    }
    if (shortcut.key === 'hdr') { handles.openSceneAssetPicker!({ category: 'hdr', scope: 'project' }); return '已打开场景 HDR 环境图选择器，请选择资源并确认。'; }
    const component = snapshot.document.components.find(item => item.id === snapshot.selection);
    if (component?.type !== 'ModelLoader') throw new Error('请先选中一个模型加载器组件');
    if (shortcut.key === 'size') { handles.openComponentEditorSection!({ componentId: component.id, section: 'modelloader' }); return `已打开“${component.name}”的尺寸适配配置，尺寸数值保持不变。`; }
    handles.openModelBakedLighting!({ componentId: component.id }); return `已打开“${component.name}”的烘焙纹理配置。`;
}
