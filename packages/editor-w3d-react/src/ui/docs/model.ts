import { createComponentMetadata, type ComponentMetadata } from '@w3d/components/catalog';
import { getEditorComponentMethods } from '@w3d/components/getEditorComponentMethods';
import { componentLoaders } from '../../runtime/loaders.js';

export interface SdkDownloadLinks { core: string; components: string; types: string }
export const sdkDownloadNames = { core: 'w3d-core-sdk-2.0.0.zip', components: 'w3d-components-sdk-2.0.0.zip', types: 'w3d-types-2.0.0.zip' } as const;
export const defaultSdkDownloads: SdkDownloadLinks = { core: '/sdk/' + sdkDownloadNames.core, components: '/sdk/' + sdkDownloadNames.components, types: '/sdk/' + sdkDownloadNames.types };
export const componentDocs: { type: string; metadata: ComponentMetadata | null }[] = Object.keys(componentLoaders).map(type => ({ type, metadata: createComponentMetadata(type) })).sort((a, b) => (a.metadata?.displayName || a.type).localeCompare(b.metadata?.displayName || b.type, 'zh-Hans-CN'));
export function formatValue(value: unknown): string {
    if (value == null) return String(value);
    if (typeof value === 'string') return value || '""';
    if (typeof value === 'number' || typeof value === 'boolean') return String(value);
    try { const text = JSON.stringify(value); return text.length > 48 ? `${text.slice(0, 45)}...` : text; }
    catch { return Object.prototype.toString.call(value); }
}
export function configEntries(value: unknown) { return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value).map(([key, value]) => ({ key, value: formatValue(value) })) : []; }
export function configFields(value: unknown) {
    if (!Array.isArray(value)) return [];
    return value.flatMap((field, index) => { if (!field || typeof field !== 'object') return []; const key = field.key || field.name || field.field || `field_${index + 1}`; return [{ key: String(key), title: String(field.label || field.title || key), type: String(field.type || field.inputType || field.component || 'unknown') }]; });
}
export async function documentationMethods(type: string) {
    const load = componentLoaders[type];
    if (!load) return [];
    const module = await load() as Record<string, unknown>, ComponentClass = module[type] ?? module.default;
    if (typeof ComponentClass !== 'function') throw new Error('SDK 导出中未找到组件类型：' + type);
    return getEditorComponentMethods(ComponentClass, createComponentMetadata(type) || {});
}
export function componentExample(type: string, id?: string, methodName = 'show') {
    const target = id ? JSON.stringify(id) : 'component.id';
    return [
        ...(id ? [] : ["import { createDocumentComponent, getComponentCapability } from '@w3d/editor-w3d-react';", '', `const capability = getComponentCapability(${JSON.stringify(type)}, editor.getSnapshot().document.components);`, "if (!capability.canAdd) throw new Error('当前宿主不可添加此组件');", `const component = createDocumentComponent(${JSON.stringify(type)}, editor.getSnapshot().document.components);`, "editor.execute({ type: 'add_component', component });", '']),
        '// 作者配置通过共享命令修改，可撤销。', `editor.execute({ type: 'update_component_state', id: ${target}, patch: { visible: true } });`, '',
        '// SDK 方法作用于运行时，参数以公开方法定义为准。', `const target = editor.getSnapshot().document.components.find(item => item.id === ${target});`, 'const runtime = editor.getRuntime();', 'if (runtime) await runtime.update(editor.getSnapshot().document);', 'const sdkComponent = target && runtime?.getScene()?.get(target.name);', `sdkComponent?.[${JSON.stringify(methodName)}]?.(/* 按方法定义传参 */);`
    ].join('\n');
}
export const coreExample = ["import { Scene } from '@w3d/core';", '', 'const scene = new Scene(container, { isResize: true });', 'await scene.init();', '// init 会启动渲染；退出时释放场景。', 'scene.dispose();'].join('\n');
export const componentsExample = ["import { Scene } from '@w3d/core';", "import { Mesh } from '@w3d/components/Mesh';", '', 'const scene = new Scene(container);', 'scene.registerComponent("Mesh", Mesh);', 'await scene.init();', 'const mesh = await scene.add("Mesh", { name: "示例箱体", type: "Box", width: 4, height: 3, depth: 4 });', 'mesh.updateConfig({ width: 5 });', '// 退出时释放全部组件与资源。', 'scene.dispose();'].join('\n');
export const editorExample = ["import { createW3DSession, mountReactW3DEditor } from '@w3d/editor-w3d-react';", "import '@w3d/ui/styles.css';", "import '@w3d/editor-w3d-react/style.css';", '', '// projectData、revision 和 saveProject 由当前宿主提供。', 'const session = createW3DSession({ projectData, revision, persist: saveProject });', 'const editor = mountReactW3DEditor(container, { session, assetHost });', '// 用户保存与 AI 确定性操作共用 execute / save。', "editor.execute({ type: 'rename_project', name: '三维项目' });", 'const save = () => editor.save();', '// 将 save / dispose 接到宿主的保存 / 退出操作。', 'const dispose = () => { editor.unmount(); session.dispose(); };'].join('\n');
