import { asRecord, freezeDocument, mergeConfig, normalizeW3DProject } from './document.js';
import type { BindingProperty, Config, PersistProject, W3DCommand, W3DProject, W3DSnapshot } from './types.js';
import { getComponentCapability } from './catalog.js';
import { duplicateDocumentComponent, remapComponentEvents } from './duplicate.js';
import { availableVariables, bindingFields, importAuthorVariables, removeAuthorVariable, upsertAuthorVariable } from './variables.js';
import { pageVariableLabel, type VariableRuntime } from '@w3d/variables';
import { validatedComponentConfig } from './validation.js';
import { validateProductionRuntime } from '@w3d/components/catalog';
import { importBimBinding, updateBimBinding, updateBimPresets } from './bim.js';
import { updateAlarmRule, updateAlarmNotifications } from './alarms.js';
import { updateComponentDataBinding, updateProjectDataSources } from './data.js';
import { updateComponentEvents } from './events.js';
import { updateProjectSettings } from './settings.js';
import { updateBusinessRuntime } from './business.js';
import { replaceProject, type ReplaceProjectCommand } from './transfer.js';
import { updateTrendState } from './trend/commands.js';

type CameraCapture = { previous: W3DProject; document: W3DProject; config: Config };

function savedTimestamp(value: unknown) {
    const time = typeof value === 'string' || typeof value === 'number' ? new Date(value).getTime() : NaN;
    return Number.isFinite(time) ? new Date(time).toISOString() : null;
}

export function createW3DSession({ projectData, revision, persist, readOnly = false, lastSavedAt: initialSavedAt, pageVariables, historyLimit = 100 }: {
    projectData: Config; revision: number; persist?: PersistProject; readOnly?: boolean; lastSavedAt?: string | number | null; pageVariables?: VariableRuntime; historyLimit?: number;
}) {
    let document = normalizeW3DProject(projectData);
    let saved = document;
    let lastSavedAt = savedTimestamp(initialSavedAt) ?? savedTimestamp(document.savedAt);
    let selection: string | null = null;
    let trafficSelection: W3DSnapshot['trafficSelection'] = null;
    let canvasSubSelection: W3DSnapshot['canvasSubSelection'] = null;
    const past: W3DProject[] = [], future: W3DProject[] = [];
    const remember = (previous: W3DProject) => {
        past.push(previous);
        if (past.length > historyLimit) past.shift();
        future.length = 0;
    };
    const listeners = new Set<(capture?: CameraCapture) => void>();
    let disposed = false;
    let inFlight: Promise<void> | null = null;
    let controller: AbortController | null = null;
    let saveState: W3DSnapshot['saveState'] = 'saved';
    let error: string | null = null;
    let applying = false;
    let agentLocks = 0, staging = false;
    const buildSnapshot = (): W3DSnapshot => ({ document, selection, trafficSelection, canvasSubSelection, revision, error, lastSavedAt,
        dirty: document !== saved, canUndo: !readOnly && past.length > 0, canRedo: !readOnly && future.length > 0,
        saving: saveState === 'saving', applying, agentExecuting: agentLocks > 0, saveState: saveState === 'saved' && document !== saved ? 'dirty' : saveState });
    let snapshot = buildSnapshot();
    const publish = (capture?: CameraCapture) => { if (!disposed && !staging) { snapshot = buildSnapshot(); listeners.forEach(listener => listener(capture)); } };
    const pageCatalog = () => JSON.stringify((pageVariables?.list('page') || []).map(variable => [variable.ref.name, variable.type, pageVariableLabel(variable)]));
    let pageCatalogKey = pageCatalog();
    const unsubscribePageVariables = pageVariables?.subscribe(() => { const next = pageCatalog(); if (next !== pageCatalogKey) { pageCatalogKey = next; publish(); } });
    const assertWritable = () => { if (disposed) throw new Error('三维文档会话已释放'); if (readOnly) throw new Error('只读场景无法修改'); if (applying) throw new Error('正在应用场景，请等待完成'); if (agentLocks && !staging) throw new Error('Agent 正在核对写入回执，请稍后编辑'); };
    const adopt = (next: W3DProject) => {
        const previous = document.components.find(item => item.id === canvasSubSelection?.componentId);
        document = freezeDocument(next);
        if (!document.components.some(item => item.id === selection)) selection = null;
        const target = document.components.find(item => item.id === trafficSelection?.componentId);
        const devices = Array.isArray(target?.config.devices) ? target.config.devices : [];
        if (target?.type !== 'TrafficRoadsideDeviceManager' || !devices.some(item => asRecord(item).id === trafficSelection?.deviceId)) trafficSelection = null;
        const canvasTarget = document.components.find(item => item.id === canvasSubSelection?.componentId);
        if (!canvasTarget || canvasSubSelection?.targetType === 'mesh' && canvasTarget.config.url !== previous?.config.url || canvasSubSelection?.targetType === 'marker-point' && !(Array.isArray(canvasTarget.config.points) && canvasTarget.config.points.some(point => String(asRecord(point).id ?? '') === canvasSubSelection?.targetId))) canvasSubSelection = null;
    };
    const commit = (next: W3DProject, capturedCamera?: Config) => {
        const previous = document;
        const before = capturedCamera ? previous.scene : previous, after = capturedCamera ? next.scene : next;
        if (before === after || JSON.stringify(before) === JSON.stringify(after)) return false;
        remember(previous); adopt(next);
        if (saveState !== 'saving') { saveState = document === saved ? 'saved' : 'dirty'; error = null; }
        publish(capturedCamera ? { previous, document, config: capturedCamera } : undefined); return true;
    };
    const commitReplacement = (next: W3DProject) => {
        const changed = commit(next);
        if (changed) { selection = null; trafficSelection = null; canvasSubSelection = null; publish(); }
        return changed;
    };
    const undoDocument = () => {
        const previous = past.pop(); if (!previous) return false;
        future.push(document); adopt(previous); if (saveState !== 'saving') saveState = document === saved ? 'saved' : 'dirty'; publish(); return true;
    };
    const settleMutation = async (mutate: () => boolean, settle: (project: W3DProject) => Promise<void>) => {
        assertWritable();
        if (inFlight) throw new Error('正在保存工程，请稍后应用场景');
        const before = { document, past: [...past], future: [...future], selection, trafficSelection, canvasSubSelection, saveState, error };
        applying = true;
        try {
            if (!mutate()) return false;
            await settle(document);
            if (disposed) throw new Error('三维文档会话已释放');
            return true;
        } catch (reason) {
            // 运行时加载失败时恢复作者、选择和两侧历史，不留下可重做的失败方案。
            if (!disposed) {
                past.splice(0, past.length, ...before.past); future.splice(0, future.length, ...before.future);
                adopt(before.document); selection = before.selection; trafficSelection = before.trafficSelection; canvasSubSelection = before.canvasSubSelection;
                saveState = before.saveState; error = before.error;
            }
            throw reason;
        } finally { applying = false; publish(); }
    };
    const execute = (command: W3DCommand) => {
        assertWritable();
        if (command.type === 'update_trend_state') return commit(updateTrendState(document, command));
        if (command.type === 'replace_project') {
            return commitReplacement(replaceProject(document, command));
        }
        if (command.type === 'update_business_runtime') return commit(updateBusinessRuntime(document, command));
        if (command.type === 'update_project_settings') return commit(updateProjectSettings(document, command));
        if (command.type === 'update_data_source_config') return commit(updateProjectDataSources(document, command));
        if (command.type === 'update_alarm_notifications') return commit(updateAlarmNotifications(document, command));
        if (command.type === 'upsert_alarm_rule' || command.type === 'remove_alarm_rule' || command.type === 'update_alarm_rule_state') return commit(updateAlarmRule(document, command));
        if (command.type === 'import_bim_binding') return commit(importBimBinding(document, command));
        if (command.type === 'update_bim_binding') return commit(updateBimBinding(document, command));
        if (command.type === 'update_bim_presets') return commit(updateBimPresets(document, command));
        if (command.type === 'rename_project') return commit({ ...document, name: command.name });
        if (command.type === 'update_scene') return commit({ ...document, scene: mergeConfig(document.scene, command.config) });
        if (command.type === 'update_ui') return commit({ ...document, ui: mergeConfig(asRecord(document.ui), command.config) });
        if (command.type === 'update_building_points') return commit({ ...document, ui: { ...asRecord(document.ui), ...(command.points !== undefined ? { buildingPoints: structuredClone(command.points) } : {}), ...(command.coordinateSystem !== undefined ? { buildingPointCoordinateSystem: structuredClone(command.coordinateSystem) } : {}) } });
        if (command.type === 'update_governance_manifest') return commit({ ...document, ui: { ...asRecord(document.ui), largeSceneGovernance: { ...asRecord(asRecord(document.ui).largeSceneGovernance), manifest: structuredClone(command.manifest) } } });
        if (command.type === 'update_camera_views') return commit({ ...document,
            scene: command.camera || command.controls ? mergeConfig(document.scene, { ...(command.camera ? { camera: command.camera } : {}), ...(command.controls ? { controls: command.controls } : {}) }) : document.scene,
            ui: mergeConfig(asRecord(document.ui), { cameraViews: command.views, currentCameraViewId: command.currentViewId }) });
        if (command.type === 'clear_components') return commit({ ...document, components: document.components.filter(item => item.locked) });
        if (command.type === 'upsert_variable') return commit(upsertAuthorVariable(document, command.variable, command.id, pageVariables));
        if (command.type === 'remove_variable') return commit(removeAuthorVariable(document, command.id));
        if (command.type === 'import_variables') return commit(importAuthorVariables(document, command.variables, command.merge));
        if (command.type === 'add_component') {
            const capability = getComponentCapability(command.component.type, document.components);
            if (!capability.canAdd) throw new Error('当前组件不可添加：' + capability.reason);
            if (document.components.some(item => item.id === command.component.id || item.name === command.component.name)) throw new Error('组件 ID 或名称已存在');
            const changed = commit({ ...document, components: [...document.components, structuredClone(command.component)] });
            selection = command.component.id; trafficSelection = null; canvasSubSelection = null; publish(); return changed;
        }
        const component = document.components.find(item => item.id === command.id);
        if (!component) throw new Error('找不到目标组件');
        if (command.type === 'duplicate_component') {
            const capability = getComponentCapability(component.type, document.components);
            if (!capability.canAdd) throw new Error('当前组件不可复制：' + capability.reason);
            const copy = duplicateDocumentComponent(component, document.components);
            const changed = commit({ ...document, components: [...document.components, copy] });
            selection = copy.id; trafficSelection = null; canvasSubSelection = null; publish(); return changed;
        }
        if (component.locked && command.type !== 'update_component_state') throw new Error('请先解锁组件');
        if (command.type === 'update_component_events') return commit(updateComponentEvents(document, component, command));
        if (command.type === 'update_data_binding') return commit(updateComponentDataBinding(document, component, command));
        if (command.type === 'update_camera_styles') {
            if (component.type !== 'CameraPointManager') throw new Error('摄像头样式只能应用到摄像头点位组件');
            const config = { ...validatedComponentConfig(component, { points: command.points, types: [] }), typeStyles: structuredClone(command.typeStyles) };
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_marker_types') {
            if (component.type !== 'PointTypeMarkerManager') throw new Error('点位类型只能应用到多类型点位组件');
            const config = { ...validatedComponentConfig(component, { types: command.types, points: command.points }), typeStateStyles: structuredClone(command.typeStateStyles) };
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_marker_snapshot') {
            if (component.type !== 'PointTypeMarkerManager') throw new Error('点位快照只能应用到多类型点位组件');
            const config = { ...component.config, dataSnapshot: structuredClone(command.snapshot) };
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_model_interaction') {
            if (component.type !== 'ModelLoader') throw new Error('交互 Mesh 只能应用到模型加载器');
            if (component.config.interactiveMeshes !== command.expectedInteractiveMeshes || component.config.url !== command.expectedUrl) throw new Error('模型资源或交互配置已变化，请关闭后重新选择');
            const config = validatedComponentConfig(component, { interactiveMeshes: structuredClone(command.names) });
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_model_baked_lighting') {
            if (component.type !== 'ModelLoader') throw new Error('烘焙配置只能应用到模型加载器');
            if (component.config.bakedLighting !== command.expectedBakedLighting || component.config.url !== command.expectedUrl) throw new Error('模型资源或烘焙配置已变化，请重新载入后保存');
            const config = { ...validatedComponentConfig(component, { bakedLighting: command.config }), bakedLighting: structuredClone(command.config) };
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_floors') {
            if (component.type !== 'ExplodedView') throw new Error('楼层配置只能应用到楼层爆炸图组件');
            const config = { ...validatedComponentConfig(component, { floorOrder: command.config.floorOrder, selectedLoaderId: command.config.selectedLoaderId }), floorMap: structuredClone(command.config.floorMap), customOffsets: structuredClone(command.config.customOffsets) };
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_production') {
            if (component.type !== 'ProductionFlow') throw new Error('生产配置只能应用到生产工艺组件');
            const config = validatedComponentConfig(component, command.config);
            validateProductionRuntime(command.businessRuntime);
            return commit({ ...document, businessRuntime: structuredClone(command.businessRuntime), components: document.components.map(item => item.id === component.id ? { ...item, config } : item) });
        }
        if (command.type === 'update_component_binding') {
            if (!command.property || command.property.split('.').some(key => !key || ['__proto__', 'constructor', 'prototype'].includes(key))) throw new Error('变量绑定属性路径无效');
            const bindings = { ...asRecord(component.variableBindings) };
            if (Object.hasOwn(command, 'expectedCurrent') && bindings[command.property] !== command.expectedCurrent) throw new Error('变量绑定已变化，请重新打开后再修改');
            const field = Object.hasOwn(bindingFields, command.property) ? bindingFields[command.property as BindingProperty] : null;
            if (command.name) {
                const variable = availableVariables(document, pageVariables).find(item => item.name === command.name);
                if (!variable || field && !field.types.includes(variable.type)) throw new Error('请选择适用于该属性的变量');
            }
            if (command.name) bindings[command.property] = command.name; else delete bindings[command.property];
            return commit({ ...document, components: document.components.map(item => item.id === component.id ? { ...item, variableBindings: bindings } : item) });
        }
        if (command.type === 'update_component_state' && command.patch.name && document.components.some(item => item.id !== component.id && item.name === command.patch.name)) throw new Error('组件名称已存在');
        const components = command.type === 'remove_component' ? document.components.filter(item => item.id !== command.id) :
            document.components.map(item => item.id !== command.id ? item : command.type === 'update_component' ?
                { ...item, config: validatedComponentConfig(item, command.config) } : { ...item, ...command.patch, ...(command.patch.name ? { config: { ...item.config, name: command.patch.name, id: item.id }, ...(Array.isArray(item.events) ? { events: remapComponentEvents(item.events, [item.id, item.config.id], item.id) } : {}) } : {}) });
        const changed = commit({ ...document, components });
        if (command.type === 'remove_component' && selection === command.id) { selection = null; publish(); }
        return changed;
    };
    const stageCommands = (commands: readonly W3DCommand[]) => {
        const before = { document, past: [...past], future: [...future], selection, trafficSelection, canvasSubSelection, saveState, error };
        staging = true;
        try {
            for (const command of commands) execute(command);
            return { before, document, selection, trafficSelection, canvasSubSelection };
        } finally {
            staging = false; document = before.document; selection = before.selection; trafficSelection = before.trafficSelection; canvasSubSelection = before.canvasSubSelection;
            past.splice(0, past.length, ...before.past); future.splice(0, future.length, ...before.future); saveState = before.saveState; error = before.error;
        }
    };
    return {
        availableVariables: () => availableVariables(document, pageVariables),
        getSnapshot: () => snapshot,
        subscribe(listener: (capture?: CameraCapture) => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
        execute,
        executeMany(commands: readonly W3DCommand[]) {
            assertWritable();
            const candidate = stageCommands(commands);
            selection = candidate.selection; trafficSelection = candidate.trafficSelection; canvasSubSelection = candidate.canvasSubSelection;
            const changed = commit(candidate.document);
            if (!changed) publish();
            return changed;
        },
        assertWritable,
        isReadOnly: () => readOnly,
        canPersist: () => Boolean(persist) && !readOnly && !disposed,
        lockForAgent() {
            if (disposed) throw new Error('三维文档会话已释放');
            agentLocks++; publish(); let released = false;
            return () => { if (!released) { released = true; agentLocks--; publish(); } };
        },
        async commitAgent(commands: W3DCommand[], expectedRevision: number, signal: AbortSignal) {
            if (disposed || readOnly || !persist) throw new Error('当前场景不能保存 Agent 修改');
            if (applying || inFlight) throw new Error('场景正在应用或保存，请稍后执行');
            if (revision !== expectedRevision) throw new Error('工程版本已变化，请重新生成计划');
            signal.throwIfAborted();
            // 通过同一命令与校验生成候选，但保存成功前不发布作者状态或历史。
            const { before, document: candidate, selection: selected } = stageCommands(commands);
            signal.throwIfAborted(); applying = true; saveState = 'saving'; error = null; publish();
            controller = new AbortController();
            try {
                // 写入已发出后等待实际回执；停止不能把已提交结果误报为未执行。
                const receipt = await persist({ projectData: candidate, expectedRevision, signal: controller.signal, origin: 'agent' });
                if (disposed) throw new Error('三维文档会话已释放，写入结果需重新读取');
                if (receipt.draftRevision !== expectedRevision + 1) throw new Error('保存回执未返回预期工程版本，请重新加载后确认结果');
                if (candidate !== before.document) remember(before.document);
                adopt(candidate); selection = selected; revision = receipt.draftRevision; saved = candidate; saveState = 'saved';
                lastSavedAt = savedTimestamp(receipt.lastSavedAt) ?? new Date().toISOString();
                return receipt;
            } catch (reason) {
                if (!disposed) { error = reason instanceof Error ? reason.message : '保存失败'; saveState = asRecord(reason).code === 'PROJECT_REVISION_CONFLICT' ? 'conflict' : 'failed'; }
                throw reason;
            } finally { applying = false; controller = null; publish(); }
        },
        async applyProject(command: ReplaceProjectCommand, settle: (project: W3DProject) => Promise<void>) {
            assertWritable();
            const next = replaceProject(document, command);
            return settleMutation(() => commitReplacement(next), settle);
        },
        async undoProject(expected: W3DProject, settle: (project: W3DProject) => Promise<void>) {
            if (document !== expected) throw new Error('场景已有后续编辑，不能覆盖撤销');
            return settleMutation(undoDocument, settle);
        },
        select(id: string | null) {
            if (id !== null && !document.components.some(item => item.id === id)) throw new Error('找不到目标组件');
            if (selection !== id) { trafficSelection = null; canvasSubSelection = null; }
            selection = id; publish();
        },
        setCanvasSubSelection(value: W3DSnapshot['canvasSubSelection']) {
            if (value && !document.components.some(item => item.id === value.componentId)) throw new Error('找不到目标组件');
            if (value) { selection = value.componentId; trafficSelection = null; }
            canvasSubSelection = value ? { ...value, ...(value.meshMeta ? { meshMeta: { ...value.meshMeta } } : {}) } : null; publish();
        },
        selectTrafficDevice(componentId: string, deviceId: string) {
            const component = document.components.find(item => item.id === componentId);
            const devices = Array.isArray(component?.config.devices) ? component.config.devices : [];
            if (component?.type !== 'TrafficRoadsideDeviceManager' || !devices.some(item => asRecord(item).id === deviceId)) throw new Error('找不到目标路侧设备');
            selection = componentId; trafficSelection = { componentId, deviceId }; canvasSubSelection = null; publish();
        },
        undo() { assertWritable(); undoDocument(); },
        redo() { assertWritable(); const next = future.pop(); if (!next) return; past.push(document); adopt(next); if (saveState !== 'saving') saveState = document === saved ? 'saved' : 'dirty'; publish(); },
        captureCamera(config: Config) {
            assertWritable(); return commit({ ...document, scene: mergeConfig(document.scene, config) }, config);
        },
        save() {
            if (inFlight) return inFlight;
            assertWritable();
            if (!persist) return Promise.reject(new Error('宿主未提供保存接口'));
            const savingDocument = document;
            controller = new AbortController();
            const signal = controller.signal;
            saveState = 'saving'; error = null; publish();
            const expectedRevision = revision;
            inFlight = Promise.resolve().then(() => persist({ projectData: savingDocument, expectedRevision, signal })).then(receipt => {
                if (disposed) return;
                if (!Number.isInteger(receipt.draftRevision) || receipt.draftRevision !== expectedRevision + 1) throw new Error('保存回执与本次提交版本不一致，请重新加载后确认结果');
                revision = receipt.draftRevision; saved = savingDocument; saveState = document === saved ? 'saved' : 'dirty';
                lastSavedAt = savedTimestamp(receipt.lastSavedAt) ?? new Date().toISOString();
            }).catch((reason: unknown) => {
                if (!disposed) { error = reason instanceof Error ? reason.message : '保存失败'; saveState = asRecord(reason).code === 'PROJECT_REVISION_CONFLICT' ? 'conflict' : 'failed'; }
                throw reason;
            }).finally(() => { inFlight = null; controller = null; publish(); });
            return inFlight;
        },
        dispose() { disposed = true; unsubscribePageVariables?.(); controller?.abort(); listeners.clear(); past.length = 0; future.length = 0; }
    };
}
export type W3DSession = ReturnType<typeof createW3DSession>;
