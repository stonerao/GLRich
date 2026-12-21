import type { W3DSession } from '@w3d/editor-w3d-react';
import type { AgentHost } from '../../core/types';
import { availableW3DShortcuts, executeW3DEditorShortcut, selectComponentAsset, editorPanelRequest, assetLibraryRequest, listSceneModels, prepareModelScene, type W3DEditorCommandHandles, type AssetHost } from '@w3d/editor-w3d-react/host';
import { sceneContentHash } from '@w3d/contracts/scene-content-hash';
import { AGENT_POINTER_ONLY_MESSAGE, filterAgentComponentCapability, isAgentTrustedPointerCall } from '@w3d/contracts';
import { asRecord, getComponentCapability, listLibraryComponents, type W3DProject } from '@w3d/editor-w3d-react/core';
import { findW3DComponent as findComponent, w3dAuthorCommands, w3dAuthorTools } from './commands';
import { prepareDeviceSetup } from './device';
import { modelPlacement, type ModelViewport } from './model-placement';
export function createW3DEditorAgentHost({ projectId, route, session, ownerKey = 'w3d:' + projectId, portalContainer, embedded, whenDocumentReady, assetHost, componentMeshCount, modelViewport, ...handles }: { projectId: string; route: string; session: W3DSession; ownerKey?: string; portalContainer?: HTMLElement | null; embedded?: { pageUid: string; componentId: string; lock: () => () => void }; whenDocumentReady?: (document: W3DProject, signal: AbortSignal) => Promise<void>; assetHost?: AssetHost; componentMeshCount?: (componentId: string) => number; modelViewport?: ModelViewport } & W3DEditorCommandHandles): AgentHost {
    const { getLoadedAssets, callComponentMethod, openPanel, openAssetLibrary, waitComponentReady, openSceneAssetPicker, openComponentAssetPicker, closeComponentAssetPicker, openComponentEditorSection, openModelBakedLighting, openManager } = handles;
    const canBuildScene = () => Boolean(assetHost?.list && waitComponentReady && session.canPersist());
    const selected = () => { const snapshot = session.getSnapshot(); return snapshot.document.components.find(component => component.id === snapshot.selection) || null; };
    const assetTargetInput = (input: Record<string, unknown>) => {
        const component = selected();
        return ['id', 'componentId', 'name', 'type', 'query', 'index'].some(key => input[key] !== undefined) ? input : { ...input, ...(component?.type === 'ModelLoader' ? { componentId: component.id } : { type: 'ModelLoader' }) };
    };
    const contextComponents = () => { const components = session.getSnapshot().document.components.slice(0, 200), selection = selected(); if (selection && !components.includes(selection)) components[components.length - 1] = selection; return components; };
    return { key: ownerKey, projectId, label: '三维编辑器', caption: session.getSnapshot().document.name || undefined, portalContainer,
        modeling: waitComponentReady && session.canPersist() && projectId ? modelPlacement(session, waitComponentReady, ownerKey, modelViewport) : undefined,
        modelingTarget: JSON.stringify([projectId, embedded?.pageUid || '', embedded?.componentId || '']),
        composerComponents: () => {
            const { document, selection } = session.getSnapshot();
            return document.components.map(({ id, name, type }) => ({ id, name, type }))
                .sort((a, b) => Number(b.id === selection) - Number(a.id === selection));
        },
        lock: () => { const releaseParent = embedded?.lock(), release = session.lockForAgent(); return () => { release(); releaseParent?.(); }; },
        chatContext: () => { const snapshot = session.getSnapshot(); return { editorKind: 'w3d', components: contextComponents().map(component => ({ id: component.id, name: component.name, type: component.type, config: component.config })), ...(snapshot.selection ? { selectedComponentId: snapshot.selection } : {}), scene: snapshot.document.scene }; },
        selection: { subscribe: session.subscribe, getSnapshot: selected, question: () => { const component = selected(); return component ? `请解释一下这个 ${component.type} 组件的配置参数，以及如何使用它？` : null; } },
        shortcuts: [...(canBuildScene() ? [{ label: '用模型搭建工厂', input: '用模型搭建一个工厂场景' }] : []), ...availableW3DShortcuts(handles).map(item => ({ label: item.label, input: item.text }))],
        local: async input => executeW3DEditorShortcut(session, handles, input),
        request: async input => {
            const snapshot = session.getSnapshot(), components = contextComponents(), selection = selected();
            const fingerprint = await sceneContentHash(snapshot.document), recipe = asRecord(snapshot.document.sceneRecipe);
            if (session.getSnapshot().document !== snapshot.document) throw new Error('当前场景已变化，请重新发送');
            return { input, scope: 'W3D', projectId: projectId || undefined, ...(embedded ? { pageUid: embedded.pageUid } : {}), baseRevision: snapshot.revision, context: { source: 'W3D_SHORTCUT', editorKind: 'w3d', route, editorInstanceId: ownerKey, contentFingerprint: fingerprint, ...(embedded ? { embeddedScenes: [{ componentId: embedded.componentId, name: snapshot.document.name, contentHash: fingerprint, namespace: String(recipe.namespace || `page:${embedded.pageUid}:${embedded.componentId}`), features: Array.isArray(recipe.features) ? recipe.features.filter((value): value is string => typeof value === 'string') : [] }] } : {}), selectedComponentIds: selection ? [selection.id] : [], components: components.map(component => ({ id: component.id, name: component.name, type: component.type })), availableActions: ['w3d.find_component', 'w3d.list_components', 'w3d.select_component', 'w3d.get_component_capability', ...(assetHost?.list ? ['w3d.list_models'] : []), ...(canBuildScene() ? ['w3d.build_model_scene'] : []), ...(session.canPersist() ? w3dAuthorTools.filter(tool => (tool !== 'w3d.select_component_asset' || assetHost?.list) && (tool !== 'w3d.setup_device_exploded_view_with_model' || assetHost?.list && waitComponentReady && callComponentMethod)) : []), ...(session.canPersist() && callComponentMethod ? ['w3d.call_component_method'] : []), ...(openSceneAssetPicker ? ['w3d.open_scene_asset_picker'] : []), ...(openComponentAssetPicker ? ['w3d.open_component_asset_picker'] : []), ...(openComponentEditorSection ? ['w3d.open_component_editor_section'] : []), ...(openModelBakedLighting ? ['w3d.open_model_baked_lighting'] : []), ...(openManager ? ['w3d.open_manager'] : []), ...(openPanel ? ['w3d.open_panel'] : []), ...(openAssetLibrary ? ['w3d.open_asset_library'] : []), ...(waitComponentReady ? ['w3d.wait_component_ready'] : [])] } };
        },
        execute: async (call, run, signal, expectedFingerprint) => {
            signal.throwIfAborted();
            const runtimeMethod = call.toolName === 'w3d.call_component_method';
            const setupDevice = call.toolName === 'w3d.setup_device_exploded_view_with_model';
            const buildScene = call.toolName === 'w3d.build_model_scene';
            if (runtimeMethod || buildScene || w3dAuthorTools.some(tool => tool === call.toolName)) {
                if (call.riskLevel !== 'WRITE' || run.scope !== 'W3D' || run.projectId !== projectId || (run.pageUid || undefined) !== embedded?.pageUid) throw new Error('三维写入授权或目标不一致');
                if (run.editorInstanceId !== ownerKey) throw new Error('计划所属三维编辑器实例已变化，请重新生成计划');
                const snapshot = session.getSnapshot();
                if (!expectedFingerprint && snapshot.dirty) throw new Error('历史计划缺少场景指纹，请先保存并重新生成计划');
                if (expectedFingerprint && expectedFingerprint !== await sceneContentHash(snapshot.document)) throw new Error('计划生成后场景已修改，请重新生成计划');
                signal.throwIfAborted();
                if (session.getSnapshot().document !== snapshot.document) throw new Error('当前场景已变化，请重新生成计划');
                const revision = Number(call.baseRevision);
                if (!Number.isInteger(revision) || revision < 1) throw new Error('三维写入缺少有效版本');
                if (runtimeMethod) {
                    if (isAgentTrustedPointerCall(call.toolName, call.input)) throw new Error(AGENT_POINTER_ONLY_MESSAGE);
                    if (!callComponentMethod || !session.canPersist()) throw new Error('当前宿主未开放组件方法调用');
                    if (snapshot.dirty) throw new Error('请先保存场景，再生成组件方法调用计划');
                    if (snapshot.revision !== revision) throw new Error('工程版本已变化，请重新生成计划');
                    const component = findComponent(session, call.input, true);
                    const result = await callComponentMethod({ ...call.input, componentId: component.id }, signal);
                    return { ...result, runtimeEffect: true, persisted: false, editorInstanceId: ownerKey, draftRevision: revision, contentFingerprint: await sceneContentHash(session.getSnapshot().document) };
                }
                const assetInput = call.toolName === 'w3d.select_component_asset' ? assetTargetInput(call.input) : call.input;
                const target = ['w3d.add_event', 'w3d.update_event', 'w3d.select_component_asset'].includes(call.toolName) ? findComponent(session, assetInput, true) : null;
                if (call.toolName === 'w3d.select_component_asset' && !assetHost?.list) throw new Error('当前宿主未提供资源搜索');
                const asset = call.toolName === 'w3d.select_component_asset' ? await selectComponentAsset(snapshot.document, target!.id, projectId, call.input, assetHost!, signal, () => session.getSnapshot().document === snapshot.document, { source: getLoadedAssets?.(), prepare: openComponentAssetPicker }) : null;
                if (setupDevice && (!assetHost?.list || !waitComponentReady || !callComponentMethod)) throw new Error('当前宿主未开放完整设备分解组合操作');
                if (buildScene && !canBuildScene()) throw new Error('当前宿主未开放模型搭建场景');
                const scene = buildScene ? await prepareModelScene(session, projectId, call.input, assetHost!, signal) : null;
                const prepared: ReturnType<typeof w3dAuthorCommands> = scene ?? (setupDevice ? await prepareDeviceSetup(session, projectId, call.input, assetHost!, signal) : asset ? { commands: [asset.command], componentId: target!.id, openProperties: true, result: { asset: asset.asset, assetSource: asset.source } } : w3dAuthorCommands(session, call.toolName, call.input, target ? componentMeshCount?.(target.id) ?? 0 : 0)), previousSelection = snapshot.selection;
                const receipt = await session.commitAgent(prepared.commands, revision, signal);
                if (prepared.select === false) session.select(previousSelection);
                const document = session.getSnapshot().document;
                let runtimeReady = false, runtimeError = '';
                const runtimeResult: Record<string, unknown> = {};
                try {
                    if (scene) {
                        await Promise.all(scene.readyModelIds.map(componentId => waitComponentReady!({ componentId, state: 'modelLoaded', timeoutMs: 120000 }, signal)));
                        if (whenDocumentReady) await whenDocumentReady(document, signal);
                        runtimeReady = true;
                        Object.assign(runtimeResult, { completed: true, persisted: true });
                    } else if (prepared.startDeviceId && prepared.modelLoaderId) {
                        const timeoutMs = typeof call.input.timeoutMs === 'number' ? call.input.timeoutMs : undefined, intervalMs = typeof call.input.intervalMs === 'number' ? call.input.intervalMs : undefined;
                        await waitComponentReady!({ componentId: prepared.modelLoaderId, state: 'modelLoaded', timeoutMs, intervalMs }, signal);
                        await waitComponentReady!({ componentId: prepared.startDeviceId, timeoutMs, intervalMs }, signal); runtimeReady = true;
                        const started = await callComponentMethod!({ componentId: prepared.startDeviceId, methodName: 'start' }, signal);
                        if (!started.targetCurrent) throw new Error('设备分解实例已变化，请核对当前画面');
                        const summary = await callComponentMethod!({ componentId: prepared.startDeviceId, methodName: 'getNodeSummary' }, signal);
                        if (!Array.isArray(summary.data) || !summary.data.length) throw new Error('没有可分解节点，工程已保存，请检查关联模型或分解层级');
                        Object.assign(runtimeResult, { completed: true, persisted: true, runtimeEffect: true, nodeCount: summary.data.length });
                    } else if (whenDocumentReady) { await whenDocumentReady(document, signal); runtimeReady = true; }
                }
                catch (error) { runtimeError = error instanceof Error ? error.message : '场景显示尚未就绪'; Object.assign(runtimeResult, { completed: false, persisted: true }); }
                if (setupDevice && runtimeResult.completed !== true) Object.assign(runtimeResult, { completed: false, persisted: true });
                if (prepared.openProperties && prepared.componentId && openComponentEditorSection) {
                    try { openComponentEditorSection({ componentId: prepared.componentId, section: prepared.openSection || 'properties' }); }
                    catch (error) { runtimeError ||= error instanceof Error ? error.message : '属性面板未打开'; }
                }
                if (asset) { session.select(target!.id); try { closeComponentAssetPicker?.(); } catch (error) { runtimeError ||= error instanceof Error ? error.message : '资源选择器未关闭'; } }
                return { committed: true, draftRevision: receipt.draftRevision, contentFingerprint: await sceneContentHash(document), ...(prepared.componentId ? { componentId: prepared.componentId } : {}), ...prepared.result, ...runtimeResult, runtimeReady, ...(runtimeError ? { runtimeError } : {}) };
            }
            if (call.riskLevel !== 'READ') throw new Error('此三维操作尚未迁入 React 客户端：' + call.toolName);
            if (call.toolName === 'w3d.list_models' && assetHost?.list) return { accepted: true, ...await listSceneModels(assetHost, projectId, call.input, signal) };
            if (call.toolName === 'w3d.get_component_capability') {
                const components = session.getSnapshot().document.components, type = String(call.input.type || ''), query = String(call.input.query || '').trim().toLowerCase();
                const capability = type ? getComponentCapability(type, components) : listLibraryComponents(components)
                    .filter(item => (!call.input.category || item.category === call.input.category) && [item.type, item.displayName, item.description].some(value => value.toLowerCase().includes(query)))
                    .slice(0, Math.min(12, Math.max(1, Number(call.input.limit) || 5)))
                    .map(({ metadata, ...item }) => item);
                return { accepted: true, capability: filterAgentComponentCapability(capability) };
            }
            if (call.toolName === 'w3d.open_panel' && openPanel) {
                const request = editorPanelRequest(call.input); openPanel(request); return { accepted: true, ...request, awaitingInput: true };
            }
            if (call.toolName === 'w3d.open_asset_library' && openAssetLibrary) {
                const request = assetLibraryRequest(call.input); openAssetLibrary(request); return { accepted: true, ...request, awaitingSelection: true };
            }
            if (call.toolName === 'w3d.wait_component_ready' && waitComponentReady) {
                const component = findComponent(session, call.input, true);
                return { accepted: true, ...await waitComponentReady({ componentId: component.id, state: typeof call.input.state === 'string' ? call.input.state : undefined, timeoutMs: typeof call.input.timeoutMs === 'number' ? call.input.timeoutMs : undefined, intervalMs: typeof call.input.intervalMs === 'number' ? call.input.intervalMs : undefined }, signal) };
            }
            if (call.toolName === 'w3d.find_component') { const component = findComponent(session, call.input); return { accepted: true, component }; }
            if (call.toolName === 'w3d.list_components') { const query = String(call.input.query || ''); return { accepted: true, components: session.getSnapshot().document.components.filter(item => (!call.input.type || item.type === call.input.type) && (!query || item.name.includes(query))).map(({ id, name, type, visible, previewVisible, locked }) => ({ id, name, type, visible, previewVisible, locked })) }; }
            if (call.toolName === 'w3d.open_manager' && call.riskLevel === 'READ' && openManager) {
                const manager = String(call.input.manager || '').trim(); openManager({ manager }); return { accepted: true, manager, awaitingInput: true };
            }
            if (call.toolName === 'w3d.open_scene_asset_picker' && call.riskLevel === 'READ' && openSceneAssetPicker) {
                const category = String(call.input.category || 'hdr').trim(), scope = String(call.input.scope || 'public').trim(), keyword = String(call.input.keyword || '').trim();
                openSceneAssetPicker({ category, scope, keyword }); return { accepted: true, category, scope, keyword, awaitingSelection: true };
            }
            if (call.toolName === 'w3d.open_component_asset_picker' && call.riskLevel === 'READ' && openComponentAssetPicker) {
                const component = findComponent(session, assetTargetInput(call.input), true), field = String(call.input.field || 'url').trim(), category = String(call.input.category || (component.type === 'HDRLoader' ? 'hdr' : 'model')).trim(), scope = String(call.input.scope || 'public').trim(), keyword = String(call.input.keyword || '').trim(), path = typeof call.input.path === 'string' ? call.input.path : undefined;
                openComponentAssetPicker({ componentId: component.id, field, category, scope, keyword, path });
                return { accepted: true, componentId: component.id, field, category, scope, keyword, path, awaitingSelection: true };
            }
            if (call.toolName === 'w3d.open_model_baked_lighting' && call.riskLevel === 'READ' && openModelBakedLighting) {
                const component = findComponent(session, call.input, true);
                openModelBakedLighting({ componentId: component.id });
                return { accepted: true, componentId: component.id, awaitingInput: true };
            }
            if (call.toolName === 'w3d.open_component_editor_section' && call.riskLevel === 'READ' && openComponentEditorSection) {
                const component = findComponent(session, call.input, true), section = String(call.input.section || 'properties').trim() || 'properties';
                openComponentEditorSection({ componentId: component.id, section });
                return { accepted: true, componentId: component.id, section, awaitingInput: true };
            }
            if (call.toolName !== 'w3d.select_component' || call.riskLevel !== 'READ') throw new Error('此三维操作尚未迁入 React 客户端：' + call.toolName);
            const component = findComponent(session, call.input);
            session.select(component.id); return { accepted: true, componentId: component.id, name: component.name };
        } };
}
