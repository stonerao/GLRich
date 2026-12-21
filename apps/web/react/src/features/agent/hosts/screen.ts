import { findComponent, findComponentById, isLocked, locateComponents, readDocument, readPath, serializeDocument, walkComponents, record, writePath, type ScreenComponent, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { chartTableColumnResourcePresentationCapability } from '@w3d/contracts/schemas';
import type { Project, ProjectPage } from '../../../api/projects';
import { fetchPage } from '../../../api/projects';
import { createRegisteredComponent, screenRenderers, screenRenderer, type RegisteredScreenKey } from '../../../editors/screen/registry';
import { applyControl as applySectionCardControl } from '../../../editors/screen/components/Basics/Layout/ScreenSectionCard/controls';
import { applyScreenSectionCardPreset, screenSectionCardPresetMap } from '../../../editors/screen/components/Basics/Layout/ScreenSectionCard/defaults';
import { applyScreenPanelBasePreset, screenPanelBasePresetMap } from '../../../editors/screen/components/Basics/Layout/ScreenPanelBase/defaults';
import { applyFadeMaskPreset, fadeMaskPresetMap } from '../../../editors/screen/components/Basics/Layout/ScreenFadeMask/defaults';
import type { AgentHost } from '@w3d/agent-react/core/types';
import { referencePath, type ComposerReference } from '@w3d/agent-react/composer/references';
import { pageNavigationHref } from '../../../editors/screen/controls/navigation/model';
import { sha256Text } from '@w3d/agent-react/core/hash';
import { applyBindingDraft, previewBindingDraft } from '../artifacts/binding/apply';
import { prepareDashboard, applyDashboard, undoDashboard, dashboardFeedback } from '../artifacts/dashboard/prepare';
import { resolveSectionCardPreset } from '../artifacts/dashboard/presets';
import { dashboardTransport } from '../artifacts/dashboard/services';
import { requestData } from '../../../api/client';
import { availableProfiles, baseProfileKey } from '../../../editors/screen/profiles/model';
import { isCustomComponent } from '../../../editors/screen/custom/identity';
import { customAgentProperties } from '../../../editors/screen/custom/capabilities';
import { resolveBasicColumn } from '../../../editors/screen/tables/basic/agent';
import { setBasicColumnLayout } from '../../../editors/screen/tables/basic/column-layout';
import { setBasicColumnTitle } from '../../../editors/screen/tables/basic/column-titles';
import { basicColumnSortMode, isBasicColumnSortKnown, setBasicColumnSortIconMode, setBasicColumnSortMode, type BasicColumnSortIconMode, type BasicColumnSortMode } from '../../../editors/screen/tables/basic/column-sort-mode';
import { setBasicColumnFilterMode, type BasicColumnFilterMode } from '../../../editors/screen/tables/basic/column-filter-mode';
import { hasLegacyColumnSpan, setBasicColumnRowSpanMode, type BasicColumnRowSpanMode } from '../../../editors/screen/tables/basic/column-row-span';
import { basicColumnPresentation, basicPresentationCommand, patchBasicColumnPresentation } from '../../../editors/screen/tables/basic/presentation';
import { basicSavedLegacyRender, inferBasicLegacyRender, setBasicSavedLegacyRender, type BasicAutomaticRender } from '../../../editors/screen/tables/basic/legacy-render-migration';
import { basicSavedLegacySort, inferBasicLegacySort, setBasicSavedLegacySort, type BasicAutomaticSort } from '../../../editors/screen/tables/basic/legacy-sort-migration';
import { basicRowExpansionCommand, patchBasicRowExpansion } from '../../../editors/screen/tables/basic/row-expansion';
import { prepareBasicCompoundRowRuleCommand, prepareBasicRowRuleCommand } from '../../../editors/screen/tables/basic/agent-row-rule';
import { setBasicRowRule } from '../../../editors/screen/tables/basic/row-rule';
import { tableData } from '../../../editors/screen/tables/model';
import { resolvePondRequest, sourceMode } from '../../../editors/screen/data/request';
import type { prepareChartSeriesStyle } from '../../../editors/screen/charts/agent/series-style';
import { resolveVideoWallChannel } from '../../../editors/screen/monitor/video/agent';
import type { AgentComponentReference, AgentDataSelection } from '../../../api/agent/types';
import { assertEmbeddedSceneWritable } from '../../../editors/screen/w3d/write-guard';

export const screenFingerprint = (components: ScreenComponent[]) => sha256Text(JSON.stringify(components.map(component => ({ id: component.id, key: component.key, attr: component.attr, option: component.option, request: component.request,
    containerConfig: component.containerConfig, groupList: component.groupList, childrenList: component.childrenList, status: component.status, chartConfig: component.chartConfig }))));
const componentIdentity = (component: ScreenComponent): AgentComponentReference => ({ id: component.id, name: String(component.chartConfig?.title || component.key || component.id),
    type: String(component.key || component.chartConfig?.key || 'unknown') });
function agentComponentReferences(components: ScreenComponent[], selection: readonly string[], input: string): AgentComponentReference[] {
    const query = input.toLocaleLowerCase(), selected = new Set(selection);
    const candidates = components.map((component, index) => {
        const reference = componentIdentity(component);
        return { component, reference, index, priority: selected.has(reference.id) ? 2 : reference.name && query.includes(reference.name.toLocaleLowerCase()) ? 1 : 0 };
    }).sort((a, b) => b.priority - a.priority).slice(0, 200).sort((a, b) => a.index - b.index);
    const items = candidates.map(({ component, reference, priority }) => ({ reference, priority,
        properties: isCustomComponent(reference.type) ? customAgentProperties(component.option) : undefined }));
    let remaining = 128;
    for (const item of [...items].sort((a, b) => b.priority - a.priority)) if (item.properties) {
        const count = Math.min(item.properties.length, 32, remaining);
        item.reference.exposedProperties = item.properties.slice(0, count);
        if (count < item.properties.length) item.reference.hasMoreExposedProperties = true;
        remaining -= count;
    }
    return items.map(item => item.reference);
}
function merge(target: Record<string, unknown>, patch: Record<string, unknown>) {
    for (const [key, value] of Object.entries(patch)) {
        if (['__proto__', 'prototype', 'constructor'].includes(key)) throw new Error('配置字段不安全');
        target[key] = value && typeof value === 'object' && !Array.isArray(value) ? merge({ ...record(target[key]) }, record(value)) : structuredClone(value);
    }
    return target;
}
function optionPatch(value: unknown) { const patch = { ...record(value) }; if (!patch.option || typeof patch.option !== 'object') return patch;
    const option = record(patch.option); delete patch.option; delete patch.chartConfig; delete patch.attr; return { ...option, ...patch }; }
function applyCustomConfig(component: ScreenComponent, updates: Record<string, unknown>) {
    if (!Object.keys(updates).length) return;
    const properties = customAgentProperties(component.option), changes: { path: (string | number)[]; value: unknown }[] = [];
    const touches = (value: unknown, path: string[]): boolean => {
        if (!path.length || !value || typeof value !== 'object' || Array.isArray(value)) return true;
        return Object.hasOwn(value, path[0]) && touches((value as Record<string, unknown>)[path[0]], path.slice(1));
    };
    const visit = (value: unknown, parts: string[]) => {
        if (parts.some(part => part.includes('.'))) throw new Error('自定义组件属性路径无效');
        const path = 'option.' + parts.join('.'), exact = properties.filter(property => property.path === path);
        if (properties.some(property => !property.writable && (path === property.path || path.startsWith(property.path + '.')))) throw new Error('自定义组件属性不可写：' + path);
        if (exact.length) {
            const matchesType = (type: string) => type === 'any' || (type === 'object' ? value !== null && typeof value === 'object' : typeof value === type && (type !== 'number' || Number.isFinite(value)));
            if (!exact.every(property => property.writable && matchesType(property.valueType))) throw new Error('自定义组件属性类型或声明无效：' + path);
            if (properties.some(property => !property.writable && property.path.startsWith(path + '.') && touches(value, property.path.slice(path.length + 1).split('.')))) throw new Error('自定义组件包含只读属性：' + path);
            changes.push({ path: parts.map(part => /^(0|[1-9]\d*)$/u.test(part) ? Number(part) : part), value }); return;
        }
        if (!value || typeof value !== 'object' || Array.isArray(value) || !properties.some(property => property.writable && property.path.startsWith(path + '.'))) throw new Error('自定义组件属性未声明：' + path);
        for (const [key, child] of Object.entries(value)) visit(child, [...parts, key]);
    };
    for (const [key, value] of Object.entries(updates)) visit(value, [key]);
    const option = structuredClone(component.option);
    for (const change of changes) {
        const previous = readPath(option, change.path);
        if (Array.isArray(previous) && change.value && typeof change.value === 'object' && !Array.isArray(change.value)) throw new Error('数组属性需要完整数组');
        const next = change.value && typeof change.value === 'object' && !Array.isArray(change.value) ? merge({ ...record(previous) }, record(change.value)) : structuredClone(change.value);
        writePath(option, change.path, next);
    }
    component.option = option;
}
function applyConfig(component: ScreenComponent, ...values: unknown[]) {
    let updates: Record<string, unknown> = {};
    for (const value of values) {
        const patch = { ...record(value) };
        if ((component.isContainer || component.childrenList) && Object.hasOwn(record(patch.option), 'containerConfig')) throw new Error('容器配置应写入 config.containerConfig');
        if (Object.hasOwn(patch, 'containerConfig') && (component.isContainer || component.childrenList)) {
            const fields = findComponent(String(component.key || component.chartConfig?.key || ''))?.capability?.configuration;
            const allowed = Array.isArray(fields) ? fields.map(record) : [];
            const validate = (input: unknown, path: string) => {
                const field = allowed.find(item => item.path === path);
                if (field) {
                    if (field.type === 'boolean' && typeof input === 'boolean') return;
                    if (field.type === 'enum' && typeof input === 'string' && Array.isArray(field.values) && field.values.includes(input)) return;
                    throw new Error('容器配置值无效：' + path);
                }
                if (!input || typeof input !== 'object' || Array.isArray(input) || !allowed.some(item => typeof item.path === 'string' && item.path.startsWith(path + '.'))) throw new Error('容器配置未声明：' + path);
                for (const [key, child] of Object.entries(input)) validate(child, path + '.' + key);
            };
            validate(patch.containerConfig, 'containerConfig');
            component.containerConfig = merge({ ...record(component.containerConfig) }, record(patch.containerConfig));
            delete patch.containerConfig;
        }
        updates = merge(updates, optionPatch(patch));
    }
    const option = { ...component.option }, key = component.key || component.chartConfig?.key, theme = updates.themePreset;
    if (isCustomComponent(key)) { applyCustomConfig(component, updates); return; }
    if (key === 'ThreeEarth01' && Object.keys(updates).some(field => field !== 'dataset')) {
        throw new Error('三维地球的组件配置仅支持航线数据');
    }
    if (key === 'ScreenSectionCard') resolveSectionCardPreset(option, updates);
    else if ((key === 'ScreenContentCard' || key === 'ScreenTitleBar') && typeof theme === 'string' && Object.hasOwn(screenSectionCardPresetMap, theme)) {
        applyScreenSectionCardPreset(option, theme as keyof typeof screenSectionCardPresetMap);
    } else if (key === 'ScreenPanelBase' && typeof theme === 'string' && Object.hasOwn(screenPanelBasePresetMap, theme)) {
        applyScreenPanelBasePreset(option, theme as keyof typeof screenPanelBasePresetMap);
    } else if (key === 'ScreenFadeMask' && typeof updates.preset === 'string' && Object.hasOwn(fadeMaskPresetMap, updates.preset)) {
        applyFadeMaskPreset(option, updates.preset as keyof typeof fadeMaskPresetMap);
    }
    component.option = merge(option, updates);
}
export function patchComponent(component: ScreenComponent, input: Record<string, unknown>) {
    const headerHeight = component.option.headerHeight, headerGap = component.option.headerGap, framePreset = component.option.framePreset;
    if (typeof input.name === 'string') component.chartConfig = { ...component.chartConfig, title: input.name };
    const keys = ['x', 'y', 'w', 'h', 'zIndex', 'offsetX', 'offsetY'], payload = record(input.payload);
    const rect = { ...record(input.attr), ...Object.fromEntries(keys.filter(key => key in payload).map(key => [key, payload[key]])), ...Object.fromEntries(keys.filter(key => key in input).map(key => [key, input[key]])) };
    for (const [key, value] of Object.entries(rect)) {
        if (!keys.includes(key) || typeof value !== 'number' || !Number.isFinite(value) || ['w', 'h'].includes(key) && value <= 0) throw new Error('组件位置或尺寸无效');
        component.attr[key] = value;
    }
    applyConfig(component, input.config, payload.config);
    if ((component.key || component.chartConfig?.key) === 'ScreenSectionCard' &&
        (component.option.headerHeight !== headerHeight || component.option.headerGap !== headerGap || component.option.framePreset !== framePreset)) applySectionCardControl(component, 'syncOffsetTop');
}
function preparePageChange<T>(prepare: () => T): T {
    try { return prepare(); }
    catch (error) { throw Object.assign(error instanceof Error ? error : new Error(String(error)), { beforeCommit: true }); }
}
function resolveComponent(document: ScreenDocument, input: Record<string, unknown>) {
    const components = [...walkComponents(document.componentList)], id = input.id || input.componentId || input.targetId;
    if (typeof id === 'string') { const item = components.find(component => component.id === id); if (!item) throw new Error('目标组件已不存在'); return item; }
    if (typeof input.index === 'number' && Number.isInteger(input.index) && document.componentList[input.index]) return document.componentList[input.index];
    const name = String(input.target || input.query || input.name || '').trim().toLowerCase();
    if (!name) throw new Error('请指定组件名称或先选择组件');
    const matches = (exact: boolean) => components.filter(component => [component.chartConfig?.title, component.key].some(value => exact ? String(value || '').toLowerCase() === name : String(value || '').toLowerCase().includes(name)));
    const exact = matches(true), found = exact.length ? exact : matches(false);
    if (found.length !== 1) throw new Error(found.length ? '匹配到多个组件，请明确名称：' + found.map(item => item.chartConfig?.title || item.id).join('、') : '未找到目标组件');
    return found[0];
}
export function screenAgentHost(options: { project: Project; page: ProjectPage; session: ScreenSession; route: string; panel: string; instanceId: string; busy: boolean;
    editingSession?: ScreenSession; profileKey?: string; isCurrent?: () => boolean; prepareInspectorInput?: () => void; prepareWrite?: () => void;
    assertSceneClean?: () => void;
    createBlankPage?: (name: string, open: boolean, runId: string, expectedRevision: number, signal: AbortSignal) => Promise<Record<string, unknown>>;
    renamePage?: (pageUid: string, pageName: string, expectedRevision: number, signal: AbortSignal) => Promise<Record<string, unknown>>;
    finishRun?: (runId: string) => void;
    openDataPicker?: (source: 'all' | 'access' | 'model') => void;
    selectedData?: AgentDataSelection;
    openTab: (tab: 'pages' | 'layers' | 'components' | 'variables' | 'resources') => void; switchPage: (pageUid: string) => Promise<void>; openSceneEditor?: (componentId: string) => void;
    controlScene?: (componentId: string, command: string, signal: AbortSignal) => Promise<Record<string, unknown>>;
    readSource?: (component: ScreenComponent) => { data: unknown; response: unknown; available: boolean };
    readPreview?: (component: ScreenComponent) => { component: ScreenComponent; available: boolean; remote: boolean } }): AgentHost {
    const { project, page, session: source } = options, session = options.editingSession || source;
    const assertCurrent = () => { if (options.isCurrent && !options.isCurrent()) throw Object.assign(new Error('分辨率档案实例已变化，请在当前档案重新生成计划'), { status: 409 }); };
    const fingerprint = (document: ScreenDocument) => options.profileKey
        ? sha256Text(JSON.stringify({ document, profileKey: options.profileKey })) : screenFingerprint(document.componentList);
    const profile = options.profileKey && availableProfiles(source.getSnapshot().document).find(item => item.key === options.profileKey);
    return { key: 'chart:' + project.id + ':' + page.pageUid, label: page.pageName + ' · ' + (profile ? profile.name : '二维编辑器'),
        pageTarget: { projectId: project.id, pageUid: page.pageUid, editorInstanceId: options.instanceId },
        composerComponents: () => {
            const snapshot = session.getSnapshot(), selected = new Set(snapshot.selection);
            return [...walkComponents(snapshot.document.componentList)].map(componentIdentity)
                .sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)));
        },
        composerReferences: () => {
            const references: ComposerReference[] = [{ key: 'project', label: project.projectName, detail: '当前项目', text: `项目「${project.projectName}」` }];
            for (const item of project.pages?.length ? project.pages : [page]) {
                const path = referencePath(new URL(pageNavigationHref(window.location.href, item.pageUid)));
                references.push({ key: 'page:' + item.pageUid, label: item.pageName, detail: '页面路由 · ' + path, text: `页面「${item.pageName}」（路由 ${path}）` });
            }
            return references;
        },
        choosePageData: options.openDataPicker ? () => options.openDataPicker?.('all') : undefined,
        finishRun: options.finishRun,
        lock: () => { options.prepareWrite?.(); return session.lockForAgent(); },
        applyBinding: async (envelope, applyOptions) => { options.prepareWrite?.(); return applyBindingDraft(session, envelope, applyOptions); },
        previewBinding: envelope => previewBindingDraft(session, envelope, options.readSource || (() => ({ data: undefined, response: undefined, available: false }))),
        prepareDashboard: (envelope, selection, signal) => prepareDashboard(session, envelope, selection.dataMode, { ...dashboardTransport, supports: type => Boolean(screenRenderer(type)), create: (type, id) => createRegisteredComponent(type as RegisteredScreenKey, id) }, signal, source, assertCurrent),
        applyDashboard: async (envelope, prepared, applyOptions) => { options.prepareWrite?.(); return applyDashboard(session, envelope, prepared, applyOptions); },
        undoDashboard: async (prepared, applyOptions) => { options.prepareWrite?.(); return undoDashboard(session, prepared, applyOptions); },
        approveDashboard: async (prepared, signal) => { const data = await dashboardFeedback(session, prepared); await requestData('/project-template/layout-feedback', { method: 'POST', data, signal }); },
        request: async (input, referencedComponentId) => {
            assertCurrent();
            const snapshot = session.getSnapshot(), author = source.getSnapshot().document, components = [...walkComponents(snapshot.document.componentList)];
            const referenced = referencedComponentId ? components.find(component => component.id === referencedComponentId) : undefined;
            if (referencedComponentId && !referenced) throw new Error('引用组件已不存在，请移除引用或重新选择');
            const selection = referenced ? [referenced.id] : snapshot.selection;
            const canUpdatePageScene = !options.profileKey || options.profileKey === baseProfileKey;
            const selected = new Set(selection), scenes = (referenced ? [] : components).filter(component => (component.key || component.chartConfig?.key) === 'W3DEditor')
                .sort((a, b) => Number(selected.has(b.id)) - Number(selected.has(a.id)));
            const selectedScenes = new Set(scenes.slice(0, 8).filter(component => selected.has(component.id)).map(component => component.id));
            const selectedComponentIds = selection.slice(0, 100);
            for (const id of selectedScenes) if (!selectedComponentIds.includes(id)) {
                if (selectedComponentIds.length < 100) selectedComponentIds.push(id);
                else for (let index = selectedComponentIds.length - 1; index > 0; index--) if (!selectedScenes.has(selectedComponentIds[index])) { selectedComponentIds[index] = id; break; }
            }
            const request: Awaited<ReturnType<AgentHost['request']>> = { input, scope: 'CHART', projectId: project.id, pageUid: page.pageUid, baseRevision: snapshot.draftRevision,
                context: { source: 'GLOBAL_CHAT', editorKind: 'chart', route: options.route, currentPanel: options.panel, editorInstanceId: options.instanceId, selectedComponentIds,
                    ...(referenced ? { referencedComponentId: referenced.id } : {}),
                    ...(options.selectedData ? { selectedData: options.selectedData } : {}),
                    components: agentComponentReferences(components, selection, input),
                    embeddedScenes: await Promise.all(scenes.slice(0, 8).map(async component => {
                        const scene = record(component.option.projectData), recipe = record(scene.sceneRecipe);
                        const childComponents = canUpdatePageScene && Array.isArray(scene.components) ? scene.components.map(record).flatMap(({ id, name, type }) =>
                            typeof id === 'string' && id && id.length <= 128 && typeof name === 'string' && name && name.length <= 160 && typeof type === 'string' && type && type.length <= 128
                                ? [{ id, name, type }] : []) : [];
                        const query = input.toLocaleLowerCase();
                        const names = childComponents.sort((a, b) => Number(query.includes(b.name.toLocaleLowerCase())) - Number(query.includes(a.name.toLocaleLowerCase()))).slice(0, 100);
                        return { componentId: component.id, name: String(component.chartConfig?.title || '三维场景'), blueprintRef: typeof recipe.blueprint === 'string' ? recipe.blueprint : undefined, namespace: typeof recipe.namespace === 'string' && recipe.namespace || `page:${page.pageUid}:${component.id}`, features: Array.isArray(recipe.features) ? recipe.features.filter((value): value is string => typeof value === 'string') : [], contentHash: await sha256Text(JSON.stringify(scene)),
                            ...(canUpdatePageScene ? { editable: !component.option.projectSource && component.option.readonly !== true && component.option.editMode !== true, components: names } : {}) };
                    })),
                    pages: referenced ? undefined : project.pages?.slice(0, 100).map(item => ({ id: item.id, pageUid: item.pageUid, name: item.pageName, isHome: item.isHome, pageRole: item.pageRole })),
                    canvas: { width: snapshot.document.editCanvasConfig.width, height: snapshot.document.editCanvasConfig.height },
                    ...(options.profileKey ? { resolutionProfile: { key: options.profileKey, name: profile ? profile.name : '母版', mode: options.profileKey === baseProfileKey ? 'base' as const : 'profile' as const,
                        width: snapshot.document.editCanvasConfig.width, height: snapshot.document.editCanvasConfig.height }, componentFingerprint: await screenFingerprint(snapshot.document.componentList) } : {}),
                    contentFingerprint: await fingerprint(author), availableActions: ['chart.open_tab', 'chart.select_component', ...(options.openSceneEditor ? ['chart.open_w3d'] : []), ...(options.controlScene ? ['chart.control_scene'] : []), 'chart.list_pages', 'chart.switch_page', 'chart.add_component', 'chart.update_component', 'chart.set_table_column_layout', 'chart.set_table_column_title', 'chart.set_table_column_sort', 'chart.set_table_column_sort_icon', 'chart.set_table_column_filter', 'chart.set_table_column_row_span', 'chart.convert_table_column_render', 'chart.convert_table_column_sort', 'chart.set_table_column_presentation', chartTableColumnResourcePresentationCapability, 'chart.set_table_row_expansion', 'chart.set_table_row_rule', 'chart.set_table_row_rule_comparison', 'chart.set_table_compound_row_rule', 'chart.set_chart_series_style', 'chart.set_video_wall_default_channel'] } };
            if (options.profileKey === baseProfileKey) request.context?.availableActions?.push('chart.edit_page_components');
            if (canUpdatePageScene && scenes.length) request.context?.availableActions?.push('chart.update_page_scene_components');
            if (options.createBlankPage) request.context?.availableActions?.push('chart.create_blank_page');
            if (options.renamePage) request.context?.availableActions?.push('chart.rename_page');
            if (options.openDataPicker) request.context?.availableActions?.push('chart.open_data_picker');
            assertCurrent();
            if (source.getSnapshot().document !== author) throw new Error('读取上下文期间页面已变化，请重新发送');
            return request;
        },
        syncRevision: async revision => {
            const remote = await fetchPage(project.id, page.pageUid), snapshot = source.getSnapshot();
            const document = readDocument(remote.contentJson || '{}', { width: page.width ?? project.defaultWidth, height: page.height ?? project.defaultHeight, name: project.projectName });
            document.editCanvasConfig.projectId = project.id; document.editCanvasConfig.pageUid = page.pageUid;
            if (serializeDocument(document) !== source.serializeSaved() || snapshot.committing || snapshot.saveState === 'saving') return false;
            source.adoptRevision(Math.max(revision, remote.draftRevision || revision)); return true;
        },
        local: async input => {
            const tab = ({ 打开图层: 'layers', 打开组件: 'components', 打开页面: 'pages', 打开变量: 'variables', 打开资源: 'resources' } as const)[input.trim() as '打开图层'];
            if (!tab) return null; options.openTab(tab); return '已打开' + input.trim().replace(/^打开/, '');
        },
        execute: async (call, run, signal, expectedFingerprint) => {
            assertCurrent();
            if (run.resolutionProfile && run.editorInstanceId !== options.instanceId) throw new Error('任务所属档案实例已变化，请重新生成计划');
            signal.throwIfAborted(); if (options.busy) throw new Error('页面操作正在处理中，请稍后重试');
            if (call.riskLevel === 'WRITE') options.prepareWrite?.();
            else if (call.toolName === 'chart.select_component' || call.toolName === 'chart.open_w3d') options.prepareInspectorInput?.();
            const input = call.input, snapshot = session.getSnapshot(), author = source.getSnapshot().document;
            if (call.toolName === 'chart.create_blank_page') {
                const revision = Number(call.baseRevision), name = String(input.name || '').trim();
                if (call.riskLevel !== 'WRITE' || !options.createBlankPage || !name || name.length > 100 || !Number.isSafeInteger(revision) || revision < 1) throw new Error('空白页创建参数或授权无效');
                return options.createBlankPage(name, input.open === true, run.id, revision, signal);
            }
            if (call.toolName === 'chart.rename_page') {
                const from = typeof input.from === 'string' ? input.from.trim() : '';
                const to = typeof input.to === 'string' ? input.to.trim() : '';
                const revision = Number(call.baseRevision);
                const target = preparePageChange(() => {
                    if (!from || !to || to.length > 100 || !Number.isSafeInteger(revision) || revision < 1 || call.riskLevel !== 'WRITE') throw Error('页面更名参数无效');
                    const matches = project.pages?.filter(item => item.pageName === from) || [];
                    if (matches.length !== 1) throw Error(matches.length ? '有多个同名页面，无法唯一确定要更名的页面' : '当前工程中找不到要更名的页面');
                    return matches[0];
                });
                if (!options.renamePage) throw Error('当前编辑器无法更名页面');
                return options.renamePage(target.pageUid, to, revision, signal);
            }
            if (call.toolName === 'chart.open_data_picker') {
                const kind = input.source;
                if (!options.openDataPicker || call.riskLevel !== 'READ' || (kind !== 'all' && kind !== 'access' && kind !== 'model')) throw new Error('当前编辑器无法选择数据');
                options.openDataPicker(kind);
                return { opened: true, source: kind };
            }
            if (call.toolName === 'chart.control_scene') {
                if (call.riskLevel !== 'READ' || typeof input.componentId !== 'string' || typeof input.command !== 'string') throw new Error('场景运行命令或工具权限无效');
                if (!options.controlScene) throw new Error('当前页面的场景运行时尚未就绪');
                if (!expectedFingerprint && snapshot.dirty) throw new Error('历史计划缺少本地文档指纹，请先保存页面并重新生成计划');
                const currentFingerprint = options.profileKey && !run.resolutionProfile ? await screenFingerprint(snapshot.document.componentList) : await fingerprint(author);
                if (expectedFingerprint && expectedFingerprint !== currentFingerprint) throw new Error('计划生成后页面已修改，请重新生成计划');
                assertCurrent();
                if (source.getSnapshot().document !== author) throw new Error('执行前页面已变化，请重新生成计划');
                signal.throwIfAborted();
                return options.controlScene(input.componentId, input.command, signal);
            }
            if (call.toolName === 'chart.open_tab') {
                const tab = String(input.tab || input.panel || ''); if (!['pages', 'layers', 'components', 'variables', 'resources'].includes(tab)) throw new Error('面板名称无效');
                options.openTab(tab as 'pages'); return { accepted: true, tab };
            }
            if (call.toolName === 'chart.select_component') { const component = resolveComponent(snapshot.document, input); session.select([component.id]); return { selected: true, componentId: component.id, name: component.chartConfig?.title || component.key }; }
            if (call.toolName === 'chart.open_w3d') {
                if (call.riskLevel !== 'READ') throw new Error('打开场景的工具权限无效');
                if (snapshot.agentExecuting || snapshot.committing || snapshot.saveState === 'saving') throw new Error('页面正在执行或保存，请稍后再打开场景');
                const scenes = [...walkComponents(snapshot.document.componentList)].filter(component => (component.key || component.chartConfig?.key) === 'W3DEditor');
                const specified = ['id', 'componentId', 'targetId', 'name', 'target', 'query', 'type'].some(key => typeof input[key] === 'string' && String(input[key]).trim()) || typeof input.index === 'number';
                const selected = scenes.filter(component => snapshot.selection.includes(component.id));
                const component = specified ? resolveComponent(snapshot.document, { ...input, target: input.target || input.query || input.name || input.type }) : selected.length === 1 ? selected[0] : scenes.length === 1 ? scenes[0] : undefined;
                if (!component) throw new Error(scenes.length ? '存在多个三维场景，请明确选择目标' : '当前页面没有三维场景组件');
                if ((component.key || component.chartConfig?.key) !== 'W3DEditor') throw new Error('指定组件不是三维场景');
                const location = locateComponents(snapshot.document).find(item => item.component.id === component.id);
                if (location && isLocked(location)) throw new Error('目标三维组件或其容器已锁定');
                if (component.option.projectSource) throw new Error('引用的场景快照请在源项目编辑，或转为独立场景后编辑');
                if (component.option.editMode === true && component.option.readonly !== true) { session.select([component.id]); return { accepted: true, componentId: component.id, alreadyOpen: true }; }
                if (!options.openSceneEditor) throw new Error('当前页面的三维编辑器尚未就绪');
                options.openSceneEditor(component.id); session.select([component.id]);
                return { accepted: true, componentId: component.id, message: '将在本轮任务执行结束后打开三维编辑器' };
            }
            if (call.toolName === 'chart.list_pages') return { pages: project.pages?.map(item => ({ id: item.id, pageUid: item.pageUid, name: item.pageName, isHome: item.isHome, pageRole: item.pageRole })) || [] };
            if (call.toolName === 'chart.switch_page') {
                const ref = String(input.pageUid || input.id || input.target || input.name || input.keyword || input.query || '').trim();
                const pages = project.pages || [], exact = pages.filter(item => item.pageUid === ref || item.id === ref || item.pageName === ref), found = exact.length ? exact : pages.filter(item => item.pageName.includes(ref));
                if (!ref || found.length !== 1) throw new Error(found.length > 1 ? '页面名称不唯一，请指定完整名称' : '未找到目标页面');
                if (snapshot.dirty) throw new Error('请先保存当前页面，再切换页面');
                await options.switchPage(found[0].pageUid); return { switched: true, page: { id: found[0].id, pageUid: found[0].pageUid, name: found[0].pageName } };
            }
            const updatePageScene = call.toolName === 'chart.update_page_scene_components';
            const add = ['chart.add_component', 'page.add_component'].includes(call.toolName), update = ['chart.update_component', 'page.update_component'].includes(call.toolName), columnLayout = call.toolName === 'chart.set_table_column_layout', columnTitle = call.toolName === 'chart.set_table_column_title', columnSort = call.toolName === 'chart.set_table_column_sort', columnSortIcon = call.toolName === 'chart.set_table_column_sort_icon', columnFilter = call.toolName === 'chart.set_table_column_filter', columnRowSpan = call.toolName === 'chart.set_table_column_row_span', columnMigration = call.toolName === 'chart.convert_table_column_render', columnSortMigration = call.toolName === 'chart.convert_table_column_sort', columnPresentation = call.toolName === 'chart.set_table_column_presentation', rowExpansion = call.toolName === 'chart.set_table_row_expansion', rowRule = ['chart.set_table_row_rule', 'chart.set_table_compound_row_rule'].includes(call.toolName), seriesStyle = call.toolName === 'chart.set_chart_series_style', videoDefault = call.toolName === 'chart.set_video_wall_default_channel';
            const editPage = call.toolName === 'chart.edit_page_components';
            if (!editPage && !updatePageScene && !add && !update && !columnLayout && !columnTitle && !columnSort && !columnSortIcon && !columnFilter && !columnRowSpan && !columnMigration && !columnSortMigration && !columnPresentation && !rowExpansion && !rowRule && !seriesStyle && !videoDefault) throw new Error('当前二维客户端尚未接入工具：' + call.toolName);
            if (call.riskLevel !== 'WRITE') throw new Error('组件写入缺少授权');
            if (options.profileKey && options.profileKey !== baseProfileKey && !run.resolutionProfile) throw new Error('历史任务缺少分辨率档案，请在当前档案重新生成计划');
            if (!expectedFingerprint && snapshot.dirty) throw new Error('历史计划缺少本地文档指纹，请先保存页面并重新生成计划');
            const currentFingerprint = options.profileKey && !run.resolutionProfile ? await screenFingerprint(snapshot.document.componentList) : await fingerprint(author);
            if (expectedFingerprint && expectedFingerprint !== currentFingerprint) throw new Error('计划生成后页面已修改，请重新生成计划');
            assertCurrent();
            if (source.getSnapshot().document !== author) throw new Error('执行前页面已变化，请重新生成计划');
            signal.throwIfAborted(); const revision = Number(call.baseRevision);
            if (!Number.isInteger(revision) || revision < 1) throw new Error('组件写入缺少有效版本');
            if (editPage) {
                if (!expectedFingerprint || run.scope !== 'CHART' || run.projectId !== project.id || run.pageUid !== page.pageUid ||
                    run.editorInstanceId !== options.instanceId || (options.profileKey && options.profileKey !== baseProfileKey)) throw new Error('操作所属的页面或档案已变化');
                const { content } = await requestData<{ content: string }>('/agent/runs/' + run.id + '/page-edit-preview', {
                    method: 'POST', data: { content: serializeDocument(snapshot.document) }, signal
                }).catch((error: Error) => { throw Object.assign(error, { beforeCommit: true }); });
                signal.throwIfAborted();
                assertCurrent();
                if (session.getSnapshot().document !== snapshot.document) throw new Error('预检期间页面发生变化，请重新生成计划');
                if (content === serializeDocument(snapshot.document)) return { committed: false, unchanged: true, draftRevision: revision, contentFingerprint: currentFingerprint };
                const next = readDocument(content);
                const receipt = await session.commit({ label: 'Agent 修改页面组件', origin: 'agent', turnId: run.id }, revision, document => {
                    document.componentList = next.componentList;
                });
                return { committed: true, draftRevision: receipt.draftRevision, contentFingerprint: await fingerprint(source.getSnapshot().document) };
            }
            if (updatePageScene) {
                if (!expectedFingerprint || run.scope !== 'CHART' || run.projectId !== project.id || run.pageUid !== page.pageUid ||
                    run.editorInstanceId !== options.instanceId || (options.profileKey && options.profileKey !== baseProfileKey)) throw new Error('联合修改的授权或所属页面已变化');
                const { layerId, layerName, sceneId, componentId } = input, config = record(input.config);
                if (typeof layerId !== 'string' || typeof layerName !== 'string' || !layerName.trim() ||
                    typeof sceneId !== 'string' || typeof componentId !== 'string' || layerId === sceneId ||
                    !Object.keys(config).length || Object.keys(config).some(key => !['name', 'position', 'rotation', 'scale'].includes(key))) throw new Error('联合修改参数无效');
                const [{ createW3DSession }, { w3dAuthorCommands }] = await Promise.all([
                    import('@w3d/editor-w3d-react/core'), import('@w3d/editor-w3d-react/host')
                ]);
                signal.throwIfAborted();
                assertCurrent();
                if (source.getSnapshot().document !== author) throw new Error('执行前页面已变化，请重新生成计划');
                const layer = locateComponents(author).find(item => item.component.id === layerId);
                if (!layer || isLocked(layer)) throw new Error('二维图层已锁定或不存在');
                options.assertSceneClean?.();
                const scene = assertEmbeddedSceneWritable(source, session, sceneId, { allowAgent: true });
                if (scene.option.projectSource || scene.option.readonly === true || scene.option.editMode === true) throw new Error('请先关闭三维编辑，或将引用快照转为独立场景');
                const child = createW3DSession({ projectData: record(scene.option.projectData), revision });
                let sceneData: ReturnType<typeof child.getSnapshot>['document'];
                try {
                    const { commands } = w3dAuthorCommands(child, 'w3d.update_component', { id: componentId, config });
                    for (const command of commands) child.execute(command);
                    sceneData = child.getSnapshot().document;
                } finally { child.dispose(); }
                const receipt = await source.commit({ label: 'Agent 同时修改二维与三维组件', origin: 'agent', turnId: run.id }, revision, document => {
                    patchComponent(findComponentById(document, layerId)!, { name: layerName });
                    findComponentById(document, sceneId)!.option.projectData = sceneData;
                });
                return { committed: true, draftRevision: receipt.draftRevision, layerId, sceneId, componentId,
                    contentFingerprint: await fingerprint(source.getSnapshot().document) };
            }
            const seriesStyling = seriesStyle ? await import('../../../editors/screen/charts/agent/series-style') : undefined;
            if (seriesStyling) {
                signal.throwIfAborted();
                assertCurrent();
                if (source.getSnapshot().document !== author) throw new Error('执行前页面已变化，请重新生成计划');
            }
            const updateDocument = preparePageChange(() => {
                if (columnSort && (!['source', 'default', 'disabled'].includes(String(input.mode)) || Object.keys(input).some(key => !['target', 'field', 'mode'].includes(key)) || ['target', 'field'].some(key => typeof input[key] !== 'string' || !String(input[key]).trim() || String(input[key]).trim().length > 128))) throw new Error('表格排序方式无效');
                if (columnSortIcon && (!['source', 'default'].includes(String(input.mode)) || Object.keys(input).some(key => !['target', 'field', 'mode'].includes(key)) || ['target', 'field'].some(key => typeof input[key] !== 'string' || !String(input[key]).trim() || String(input[key]).trim().length > 128))) throw new Error('表格排序图标无效');
                if (columnFilter && (!['source', 'exact', 'contains', 'disabled'].includes(String(input.mode)) || Object.keys(input).some(key => !['target', 'field', 'mode'].includes(key)) || ['target', 'field'].some(key => typeof input[key] !== 'string' || !String(input[key]).trim() || String(input[key]).trim().length > 128))) throw new Error('表格筛选方式无效');
                if (columnRowSpan && (!['source', 'equal', 'disabled'].includes(String(input.mode)) || Object.keys(input).some(key => !['target', 'field', 'mode'].includes(key)) || ['target', 'field'].some(key => typeof input[key] !== 'string' || !String(input[key]).trim() || String(input[key]).trim().length > 128))) throw new Error('表格合并行方式无效');
                if (columnMigration && (!['save', 'source'].includes(String(input.mode)) || Object.keys(input).some(key => !['target', 'field', 'mode'].includes(key)) || ['target', 'field'].some(key => typeof input[key] !== 'string' || !String(input[key]).trim() || String(input[key]).trim().length > 128))) throw new Error('表格列转换方式无效');
                if (columnSortMigration && (!['save', 'source'].includes(String(input.mode)) || Object.keys(input).some(key => !['target', 'field', 'mode'].includes(key)) || ['target', 'field'].some(key => typeof input[key] !== 'string' || !String(input[key]).trim() || String(input[key]).trim().length > 128))) throw new Error('表格排序转换方式无效');
                const type = String(input.componentType || input.type || '');
                if (add && !screenRenderer(type)) throw new Error('此组件尚未迁入 React：' + type);
                const component = add ? createRegisteredComponent(type as RegisteredScreenKey, crypto.randomUUID()) : undefined;
                let column: string | undefined;
                const target = update || columnLayout || columnTitle || columnSort || columnSortIcon || columnFilter || columnRowSpan || columnMigration || columnSortMigration || columnPresentation || rowExpansion || rowRule || seriesStyle || videoDefault
                    ? resolveComponent(snapshot.document, run.referencedComponentId ? { id: run.referencedComponentId } : input) : undefined;
                const presentation = columnPresentation ? basicPresentationCommand(input) : undefined;
                const expansion = rowExpansion ? basicRowExpansionCommand(input) : undefined;
                let expansionFields: string[] = [];
                let preparedRowRule: ReturnType<typeof prepareBasicRowRuleCommand> | undefined;
                let migratedRender: BasicAutomaticRender | null = null;
                let migratedSort: BasicAutomaticSort | null = null;
                let seriesChange: ReturnType<typeof prepareChartSeriesStyle> | undefined;
                let videoChannel: ReturnType<typeof resolveVideoWallChannel> | undefined;
                if (seriesStyling && target) {
                    const location = locateComponents(snapshot.document).find(item => item.component.id === target.id);
                    if (location && isLocked(location)) throw new Error('目标图表或其容器已锁定');
                    seriesChange = seriesStyling.prepareChartSeriesStyle(target, input, record(snapshot.document.editCanvasConfig));
                }
                if ((columnLayout || columnTitle || columnSort || columnSortIcon || columnFilter || columnRowSpan || columnMigration || columnSortMigration || columnPresentation || rowExpansion || rowRule) && target) {
                    if ((target.key || target.chartConfig?.key) !== 'TablesBasic' || ['records', 'detail', 'quality'].includes(String(target.option.analysisMode))) throw new Error('该操作仅支持普通表格');
                    const location = locateComponents(snapshot.document).find(item => item.component.id === target.id);
                    if (location && isLocked(location)) throw new Error('目标表格或其容器已锁定');
                    if (!rowExpansion && !rowRule && typeof input.field !== 'string' || columnLayout && !['left', 'right', 'none'].includes(String(input.placement))) throw new Error('表格列或固定位置无效');
                    if (columnTitle && !(typeof input.title === 'string' && input.reset === undefined || input.reset === true && input.title === undefined)) throw new Error('列标题与恢复原标题只能选择一项');
                    const preview = options.readPreview?.(target), shown = preview?.component || target;
                    const leaf = resolvePondRequest(record(target.request), record(snapshot.document.requestGlobalConfig));
                    const displayed = sourceMode(leaf) === 3 ? { ...shown, request: { ...record(shown.request), requestDataType: 3, dataModelConfig: leaf.dataModelConfig } } : shown;
                    if ((columnPresentation || rowExpansion || rowRule || columnSort || columnSortIcon || columnFilter || columnRowSpan || columnMigration || columnSortMigration) && (preview && !preview.available || !preview && sourceMode(leaf) !== 0 && target.option.dataMode !== 'sample')) throw new Error('表格数据尚未就绪，请刷新后重试');
                    if (columnRowSpan && input.mode === 'equal' && hasLegacyColumnSpan(tableData(displayed).dimensionMetadata)) throw new Error('表格存在旧合并列代码，请先处理后再设置相同值合并');
                    if (expansion) {
                        const data = tableData(displayed);
                        const existing = data.dimensionMetadata.filter(item => item.type === 'expand').length;
                        if (existing > 1) throw new Error('当前表格有多个展开列，请先保留一个');
                        expansionFields = expansion.mode === 'fields' ? expansion.fields.map(field => resolveBasicColumn(displayed, field, true)) : [];
                        if (new Set(expansionFields).size !== expansionFields.length) throw new Error('展开字段重复，请明确不同字段');
                    } else if (rowRule) preparedRowRule = call.toolName === 'chart.set_table_compound_row_rule' ? prepareBasicCompoundRowRuleCommand(displayed, input, run.input) : prepareBasicRowRuleCommand(displayed, input, run.input);
                    else column = resolveBasicColumn(displayed, input.field as string, columnPresentation || columnSort || columnSortIcon || columnFilter || columnRowSpan || columnMigration || columnSortMigration);
                    if (columnMigration && input.mode === 'save') {
                        if (basicColumnPresentation(target.option.columnPresentation, column!)) throw new Error('该列已有显示配置，请先恢复来源再转换');
                        if (Object.hasOwn(record(target.option.columnMigratedRender), column!) && !basicSavedLegacyRender(target.option.columnMigratedRender, column!)) throw new Error('该列已有未识别的转换配置，请先核对');
                        const data = tableData(displayed), index = data.columns.findIndex(item => item.key === column);
                        migratedRender = inferBasicLegacyRender(data.dimensionMetadata[index]?.render);
                        if (!migratedRender) throw new Error('旧列代码不能确定性转换，请手动处理');
                    }
                    if (columnSortMigration && input.mode === 'save') {
                        if (!isBasicColumnSortKnown(target.option.columnSort, column!)) throw new Error('该列已有未识别的排序方式，请先核对');
                        if (basicColumnSortMode(target.option.columnSort, column!) !== 'source') throw new Error('该列已有排序方式，请先恢复来源再转换');
                        if (Object.hasOwn(record(target.option.columnMigratedSort), column!) && !basicSavedLegacySort(target.option.columnMigratedSort, column!)) throw new Error('该列已有未识别的排序转换，请先核对');
                        const data = tableData(displayed), index = data.columns.findIndex(item => item.key === column), sorter = data.dimensionMetadata[index]?.sorter;
                        const source = sorter && typeof sorter === 'object' && !Array.isArray(sorter) ? record(sorter).compare : sorter;
                        migratedSort = inferBasicLegacySort(source);
                        if (!migratedSort) throw new Error('旧排序代码不能确定性转换，请手动处理');
                    }
                }
                if (videoDefault && target) {
                    const location = locateComponents(snapshot.document).find(item => item.component.id === target.id);
                    if (location && isLocked(location)) throw new Error('目标视频墙或其容器已锁定');
                    if (typeof input.channel !== 'string') throw new Error('请指定视频通道名称');
                    const preview = options.readPreview?.(target);
                    if ((preview && !preview.available) || (!preview && sourceMode(target.request) !== 0 && target.option.dataMode !== 'sample')) throw new Error('视频通道数据尚未就绪，请刷新后重试');
                    const request = record(target.request), leaf = target.option.dataMode === 'sample' ? request : resolvePondRequest(request, record(snapshot.document.requestGlobalConfig));
                    const displayed = { ...(preview?.component || target), request: leaf };
                    const sourceData = options.readSource?.(target);
                    videoChannel = resolveVideoWallChannel(displayed, input.channel, sourceMode(leaf) === 3, sourceData?.available ? sourceData.response : undefined);
                }
                return (document: ScreenDocument) => {
                    const item = component || findComponentById(document, target!.id)!;
                    if (columnLayout) setBasicColumnLayout(item.option, column!, { fixed: input.placement === 'none' ? undefined : input.placement });
                    else if (columnTitle) setBasicColumnTitle(item.option, column!, input.reset === true ? null : input.title as string);
                    else if (columnSort) setBasicColumnSortMode(item.option, column!, input.mode as BasicColumnSortMode);
                    else if (columnSortIcon) setBasicColumnSortIconMode(item.option, column!, input.mode as BasicColumnSortIconMode);
                    else if (columnFilter) setBasicColumnFilterMode(item.option, column!, input.mode as BasicColumnFilterMode);
                    else if (columnRowSpan) setBasicColumnRowSpanMode(item.option, column!, input.mode as BasicColumnRowSpanMode);
                    else if (columnMigration) setBasicSavedLegacyRender(item.option, column!, migratedRender);
                    else if (columnSortMigration) setBasicSavedLegacySort(item.option, column!, migratedSort);
                    else if (columnPresentation) patchBasicColumnPresentation(item.option, column!, presentation!);
                    else if (expansion) patchBasicRowExpansion(item.option, expansion.mode, expansionFields);
                    else if (preparedRowRule) setBasicRowRule(item.option, preparedRowRule.kind, preparedRowRule.rule);
                    else if (seriesChange && seriesStyling) seriesStyling.applyChartSeriesStyle(item, seriesChange);
                    else if (videoChannel) item.option.currentChannel = videoChannel.ref;
                    else patchComponent(item, input);
                    if (component) document.componentList.push(component);
                };
            });
            const receipt = await session.commit({ label: add ? 'Agent 添加组件' : columnLayout ? 'Agent 设置表格固定列' : columnTitle ? 'Agent 修改表格列标题' : columnSort ? 'Agent 设置表格排序方式' : columnSortIcon ? 'Agent 设置表格排序图标' : columnFilter ? 'Agent 设置表格筛选方式' : columnRowSpan ? 'Agent 设置表格合并行' : columnMigration ? 'Agent 转换表格列显示' : columnSortMigration ? 'Agent 转换表格排序规则' : columnPresentation ? 'Agent 设置表格列显示' : rowExpansion ? 'Agent 设置表格展开内容' : rowRule ? 'Agent 设置表格行条件' : seriesStyle ? 'Agent 设置图表系列样式' : videoDefault ? 'Agent 设置视频墙默认通道' : 'Agent 修改组件', origin: 'agent', turnId: run.id }, revision, updateDocument);
            return { committed: true, draftRevision: receipt.draftRevision, contentFingerprint: options.profileKey && !run.resolutionProfile ? await screenFingerprint(source.getSnapshot().document.componentList) : await fingerprint(source.getSnapshot().document) };
        }
    };
}
export const agentSupportedScreenTypes = () => Object.keys(screenRenderers);
