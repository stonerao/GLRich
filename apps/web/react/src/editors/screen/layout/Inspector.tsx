import { useState } from 'react';
import { findComponentById, readPath, record, writePath, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, FieldRow, ValueField } from '@w3d/ui';
import type { ScreenInspectorProps } from '../types';
import { ScreenTableListEditor } from '../components/Tables/Tables/ScreenDataTable/Configuration';
import { ScreenTableStaticData } from '../components/Tables/Tables/ScreenDataTable/StaticData';
import { MetricAnalysisSettings } from './MetricAnalysisSettings';
import { useComponentPreview, useCurrentComponentSource } from '../data/provider';
import { resolvePondRequest, sourceMode } from '../data/request';
import { metricOptions } from './metric-options';
import { layoutControls } from './controls';
import { ContainerSettings } from './ContainerSettings';
import { MediaPicker } from '../../../features/media/Picker';
import { layoutFieldLabel, StructuredFields } from './Structured';
import type { EditOption } from '../charts/Fields';
import '../charts/styles.css';
import './style.css';

function MetricSettings({ component, option, session, disabled, edit }: { component: ScreenComponent; option: DataRecord; session: ScreenSession; disabled?: boolean; edit: EditOption }) {
    const preview = useComponentPreview(component), current = useCurrentComponentSource(component), request = record(component.request);
    let leaf = request;
    try { leaf = resolvePondRequest(request, record(session.getSnapshot().document.requestGlobalConfig)); } catch { /* 公共接口不可用时不推测模型字段。 */ }
    const projectedRequest = sourceMode(leaf) === 3 ? { ...request, requestDataType: 3, dataModelConfig: leaf.dataModelConfig } : request;
    const available = preview.available && (!preview.remote || Boolean(current)) && (preview.remote || option.dataMode !== 'pending');
    return <MetricAnalysisSettings component={component} option={option} source={{ dataset: preview.component.option.dataset, request: projectedRequest, response: current?.response, available, remote: preview.remote }} disabled={disabled} edit={edit} />;
}

export function LayoutInspector({ component, session, disabled }: ScreenInspectorProps) {
    const [error, setError] = useState(''), componentKey = component.key || component.chartConfig?.key || '', controls = layoutControls[componentKey];
    const metric = componentKey === 'ScreenMetricValue', container = ['Container', 'FlexContainer', 'GridContainer'].includes(componentKey);
    const cardContainer = ['ScreenPanelBase', 'ScreenContentCard', 'ScreenSectionCard'].includes(componentKey);
    const option = metric ? metricOptions(component.option) : component.option, view = metric ? { ...component, option } : component;
    const edit = (scope: 'option' | 'containerConfig', path: string, value: unknown, handler?: string) => {
        try {
            session.updateComponent(component.id, draft => {
                const target = scope === 'option' ? draft.option : record(draft.containerConfig);
                writePath(target, path.split('.'), value);
                if (scope === 'containerConfig') draft.containerConfig = target;
                if (handler) controls?.apply(draft, handler, value);
            }, { label: '修改' + (component.chartConfig?.title || '组件') + '配置' }); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '修改失败'); }
    };
    const fields = controls?.fields || [], descriptor = new Map(fields.map(field => [field.scope + '.' + field.path, field]));
    const groups = new Map<string, { scope: 'option' | 'containerConfig'; key: string }[]>();
    const metricFields = new Set(['filterScope', 'filterFields', 'qualityFields', 'metricContract', 'filterAggregate', 'filterMeasureField', 'valuePrecision', 'filterRunningStates', 'filterKnownStates']);
    const optionKeys = Object.keys(option).filter(key => !metric || !metricFields.has(key));
    if (componentKey === 'ScreenDataTable') {
        for (const key of ['columns', 'statusRules', 'titleIconUrl']) if (!optionKeys.includes(key)) optionKeys.push(key);
        if (!optionKeys.includes('titleIconType')) optionKeys.splice(optionKeys.indexOf('titleIconUrl'), 0, 'titleIconType');
    }
    for (const key of optionKeys) {
        // panelPadding 仅用于初始化，运行时使用容器配置中的 padding。
        if (componentKey === 'ScreenPanelBase' && key === 'panelPadding') continue;
        const group = fields.find(field => field.scope === 'option' && (field.path === key || field.path.startsWith(key + '.')))?.group || (typeof option[key] === 'object' || componentKey === 'ScreenDataTable' && ['columns', 'statusRules'].includes(key) ? layoutFieldLabel(key) : '其它样式');
        if (!groups.has(group)) groups.set(group, []); groups.get(group)!.push({ scope: 'option', key });
    }
    const containerConfig = record(component.containerConfig), containerFields = fields.filter(field => field.scope === 'containerConfig' && Object.hasOwn(containerConfig, field.path));
    for (const field of containerFields) {
        if (!groups.has(field.group)) groups.set(field.group, []); groups.get(field.group)!.push({ scope: 'containerConfig', key: field.path });
    }
    const containerFieldKeys = new Set(containerFields.map(field => field.path));
    return <div className="inspector-section layout-inspector">
        {container && <ContainerSettings config={containerConfig} disabled={disabled} appearanceOnly edit={(path, value) => edit('containerConfig', path, value)} />}
        {controls?.actions.map(action => <Button key={action.handler} size="sm" variant="secondary" disabled={disabled} onClick={() => {
            try { session.updateComponent(component.id, draft => controls.apply(draft, action.handler), { label: action.label }); setError(''); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '操作失败'); }
        }}>{action.label}</Button>)}
        {[...groups].map(([group, entries], index) => <details key={group} open={index === 0}><summary>{group}</summary>{entries.map(({ scope, key }) => {
            const field = descriptor.get(scope + '.' + key), stored = readPath(scope === 'option' ? option : containerConfig, [key]);
            const value = componentKey === 'ScreenDataTable' && scope === 'option' && stored == null
                ? key === 'titleIconType' ? 'builtin' : key === 'titleIconUrl' ? '' : stored : stored;
            if (field && controls && !controls.visible(view, scope + '.' + key)) return null;
            if (componentKey === 'ScreenDataTable' && scope === 'option' && (key === 'columns' || key === 'statusRules')) return <details key={scope + '.' + key}><summary>{key === 'columns' ? '列配置' : '状态着色'}</summary>
                <ScreenTableListEditor component={component} listKey={key} disabled={disabled} change={value => edit(scope, key, value)} />
            </details>;
            if (componentKey === 'ScreenDataTable' && scope === 'option' && key === 'dataset') return <details key={scope + '.' + key}><summary>静态数据</summary>
                <ScreenTableStaticData component={component} disabled={disabled} edit={update => {
                    try { session.updateComponent(component.id, draft => update(draft.option), { label: '修改大屏信息表静态数据' }); setError(''); }
                    catch (reason) { setError(reason instanceof Error ? reason.message : '修改静态数据失败'); }
                }} />
                <details><summary>原始数据结构</summary><StructuredFields label="数据" value={value} disabled={disabled} change={next => edit(scope, key, next)} /></details>
            </details>;
            const label = field ? field.label === field.path ? field.group : field.label : layoutFieldLabel(key), choices = scope === 'option' && component.key === 'ScreenNavTabs' && key === 'activeKey' ?
                (Array.isArray(component.option.tabs) ? component.option.tabs : []).map(record).filter(item => item.key).map(item => ({ value: String(item.key), label: String(item.label || item.key) })) : field?.options;
            if (componentKey === 'ScreenSectionCard' && scope === 'option' && key === 'iconUrl') {
                return <FieldRow label={label} key="option.iconUrl"><div className="layout-image-source">
                    <ValueField definition={{ label, kind: 'text' }} value={value} disabled={disabled} onValueCommit={value => edit(scope, key, value)} />
                    <MediaPicker key={component.id} label="选择图标图片" projectId={String(session.getSnapshot().document.editCanvasConfig.projectId || '')}
                        types={['IMAGE']} disabled={disabled} choose={resource => {
                            try {
                                if (findComponentById(session.getSnapshot().document, component.id)?.option !== option) throw Error('组件配置已变化，请重新选择图标');
                                session.updateComponent(component.id, draft => {
                                    draft.option.iconUrl = resource.url;
                                    draft.option.iconType = 'image';
                                }, { label: '选择标题图标图片' });
                                setError('');
                                return true;
                            } catch (reason) {
                                setError(reason instanceof Error ? reason.message : '选择图标失败');
                                return false;
                            }
                        }} />
                </div></FieldRow>;
            }
            return field && value !== null && typeof value !== 'object' ? <FieldRow label={label} key={scope + '.' + key}><ValueField
                definition={{ label: group === label ? label : group + ' · ' + label, kind: choices ? 'select' : field.kind, min: field.min, max: field.max, step: field.step, options: choices?.map(item => ({ ...item, value: String(item.value) })) }}
                value={value} disabled={disabled} onValueCommit={value => edit(scope, key, choices?.find(item => String(item.value) === value)?.value ?? value, field.handler)} /></FieldRow> :
                <details key={scope + '.' + key}><summary>{label}</summary><StructuredFields label={label} value={value} disabled={disabled}
                    newItem={component.key === 'ScreenNavTabs' && key === 'tabs' ? () => ({ key: crypto.randomUUID(), label: '新标签' }) : undefined}
                    change={value => edit(scope, key, value, field?.handler)} /></details>;
        })}</details>)}
        {metric && <MetricSettings option={option} component={component} session={session} disabled={disabled} edit={update => {
            try { session.updateComponent(component.id, draft => update(draft.option), { label: '修改单指标统计配置' }); setError(''); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '修改统计配置失败'); }
        }} />}
        {cardContainer && <ContainerSettings config={containerConfig} disabled={disabled} appearanceOnly edit={(path, value) => edit('containerConfig', path, value)} />}
        {component.childrenList && <details><summary>容器外观与内容区域</summary><StructuredFields label="容器" value={component.containerConfig} hiddenKeys={containerFieldKeys} disabled={disabled} change={value => {
            try { session.updateComponent(component.id, draft => { draft.containerConfig = record(value); }, { label: '修改容器外观与内容区域' }); setError(''); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '修改失败'); }
        }} /></details>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
