import { useState } from 'react';
import { findComponentById, record, walkComponents, type DataRecord } from '@w3d/screen-core';
import { Button, FieldRow, Select, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import { insightThemeOptions } from '../../charts/analysis/themes';
import type { ScreenInspectorProps } from '../../types';
import type { WorkspaceBinding, WorkspaceOption } from './model';
import './style.css';

const workspaceOptions = [{ value: 'operations', label: '厂区运行' }, { value: 'business', label: '工序业务' }, { value: 'dashboard', label: '指标看板' }, { value: 'production', label: '生产流程' }];
const roleOptions = Object.entries({ entities: '对象目录', status: '运行状态', events: '事件列表', summary: '汇总指标', metrics: '对象指标', trend: '指标趋势', records: '来源记录', ledger: '台账', tasks: '任务工作台', task: '任务容器', alarms: '异常处置', observations: '巡视记录', details: '对象详情', monitor: '监控浏览器', production: '生产流程', ledgerSummary: '台账汇总', nearbyPeople: '附近人员', left: '看板左侧', right: '看板右侧', render: '画面面板', demo: '演示面板', info: '信息面板' }).map(([value, label]) => ({ value, label }));
export function SceneToolbarInspector({ component, session, disabled }: ScreenInspectorProps) {
    const option = component.option, [error, setError] = useState(''), components = [...walkComponents(session.getSnapshot().document.componentList)];
    const edit = (patch: DataRecord) => {
        try { session.updateComponent(component.id, draft => { if (findComponentById(session.getSnapshot().document, component.id)?.option !== option) throw Error('配置已变化，请重新操作'); Object.assign(draft.option, structuredClone(patch)); }, { label: '修改场景工作台配置' }); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '配置修改失败'); }
    };
    const field = (key: string, label: string, kind: ValueFieldDefinition['kind'] = 'text', settings: Partial<ValueFieldDefinition> = {}) => <FieldRow key={key} label={label}><ValueField definition={{ label: '场景工作台 ' + label, kind, ...settings }} value={option[key]} disabled={disabled} onValueCommit={value => edit({ [key]: value })} /></FieldRow>;
    const sceneRef = String(option.sceneRef || ''), targets = components.filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor'), industrial = option.runtimeMode === 'industrial', bindings = (Array.isArray(option.workspaceBindings) ? option.workspaceBindings : []) as WorkspaceBinding[];
    const sceneOptions = [
        { value: 'auto', label: '同页唯一场景' },
        ...targets.map(item => ({ value: JSON.stringify(item.id), label: `${String(item.chartConfig?.title || '三维场景')} · ${item.id}` }))
    ];
    if (sceneRef && !targets.some(item => item.id === sceneRef)) sceneOptions.push({ value: JSON.stringify(sceneRef), label: '当前引用 · ' + sceneRef });
    const editBinding = (index: number, patch: Partial<WorkspaceBinding>) => edit({ workspaceBindings: bindings.map((binding, current) => current === index ? { ...binding, ...patch } : binding) });
    const bindable = components.filter(item => item.id !== component.id && !['W3DEditor', 'SceneToolbar'].includes(item.key || item.chartConfig?.key || ''));
    const bindingContainer = (binding: WorkspaceBinding, index: number, key: 'overlayId' | 'containerId', label: string, kind: string) => {
        const selected = binding[key] || '', candidates = components.filter(item => (item.key || item.chartConfig?.key) === kind);
        const options = [{ value: 'none', label: '未指定' }, ...candidates.map(item => ({ value: JSON.stringify(item.id), label: `${String(item.chartConfig?.title || kind)} · ${item.id}` })), ...(selected && !candidates.some(item => item.id === selected) ? [{ value: JSON.stringify(selected), label: '当前引用：' + selected }] : [])];
        return <FieldRow label={label}><Select label={`工作台绑定${index + 1} ${label}`} value={selected ? JSON.stringify(selected) : 'none'} disabled={disabled} options={options} onValueChange={value => editBinding(index, { [key]: value === 'none' ? undefined : JSON.parse(value) })} /></FieldRow>;
    };
    const pages = (Array.isArray(option.cockpitPages) ? option.cockpitPages : []) as NonNullable<WorkspaceOption['cockpitPages']>;
    const editPage = (index: number, patch: Partial<(typeof pages)[number]>) => edit({ cockpitPages: pages.map((page, current) => current === index ? { ...page, ...patch } : page) });
    const movePage = (index: number, offset: number) => { const next = [...pages]; [next[index], next[index + offset]] = [next[index + offset], next[index]]; edit({ cockpitPages: next }); };
    return <div className="inspector-section screen-control-inspector">
        {field('heading', '标题')}{field('themePreset', '主题', 'select', { options: insightThemeOptions })}{field('density', '密度', 'select', { options: [{ value: 'compact', label: '紧凑' }, { value: 'standard', label: '标准' }, { value: 'comfortable', label: '宽松' }] })}
        {field('runtimeMode', '运行模式', 'select', { options: [{ value: 'generic', label: '通用场景控制' }, { value: 'industrial', label: '工业业务运行' }] })}
        {field('dataMode', '数据模式', 'select', { options: [{ value: 'pending', label: '待接入' }, { value: 'sample', label: '示例展示' }, { value: 'bound', label: '绑定场景' }] })}
        <FieldRow label="目标场景"><Select label="场景工作台 目标场景" value={sceneRef ? JSON.stringify(sceneRef) : 'auto'} disabled={disabled} options={sceneOptions} onValueChange={value => edit({ sceneRef: value === 'auto' ? '' : JSON.parse(value) })} /></FieldRow>
        {field('controlMode', '控制方式', 'select', { options: [{ value: 'overview', label: '场景总览' }, { value: 'tracking', label: '实体跟踪' }, { value: 'patrol', label: '巡检控制' }, { value: 'camera', label: '摄像头定位' }] })}
        {field('featureRef', '场景功能引用')}{field('interactionScope', '实体联动组')}{field('filterScope', '筛选联动组')}{field('followSelection', '跟随选中对象', 'boolean')}
        {!industrial && (option.followSelection || ['patrol', 'tracking', 'camera'].includes(String(option.controlMode))) && <>{(['entity', 'feature', 'sceneEntity'] as const).map((key, index) => <FieldRow key={key} label={['实体字段', '场景来源字段', '场景实体字段'][index]}><ValueField definition={{ label: '场景工作台 定位映射 ' + key, kind: 'text' }} value={record(option.selectionFields)[key]} disabled={disabled} onValueCommit={value => edit({ selectionFields: { ...record(option.selectionFields), [key]: value } })} /></FieldRow>)}</>}
        {industrial && <>
            {field('variant', '工作台形态', 'select', { options: [{ value: 'controls', label: '运行控制' }, { value: 'workspace', label: '完整工作台' }, { value: 'workspace-panel', label: '工作区面板' }, { value: 'trend-panel', label: '趋势范围' }] })}
            {field('presentation', '布局样式', 'select', { options: [{ value: 'standard', label: '标准面板' }, { value: 'alumina-sidebar', label: '业务侧栏' }, { value: 'alumina-cockpit', label: '驾驶舱导航' }] })}
            {option.presentation === 'alumina-cockpit' && <section className="workspace-binding-list" aria-label="驾驶舱导航配置"><h4>驾驶舱导航</h4>
                {pages.map((page, index) => <fieldset key={index}><legend>导航 {index + 1}</legend>
                    <FieldRow label="名称"><ValueField definition={{ label: `驾驶舱导航${index + 1} 名称`, kind: 'text' }} value={page.label} disabled={disabled} onValueCommit={label => editPage(index, { label: String(label) })} /></FieldRow>
                    <FieldRow label="运行入口"><Select label={`驾驶舱导航${index + 1} 运行入口`} value={page.action} disabled={disabled} options={[{ value: 'overview', label: '厂区总览' }, { value: 'monitor', label: '全厂监控' }, { value: 'business', label: '工序业务' }]} onValueChange={action => editPage(index, { action: action as (typeof pages)[number]['action'] })} /></FieldRow>
                    {page.action === 'business' && <FieldRow label="确切工序引用"><ValueField definition={{ label: `驾驶舱导航${index + 1} 工序引用`, kind: 'text' }} value={page.process} disabled={disabled} onValueCommit={process => editPage(index, { process: String(process) })} /></FieldRow>}
                    <FieldRow label="禁用"><ValueField definition={{ label: `驾驶舱导航${index + 1} 禁用`, kind: 'boolean' }} value={page.disabled} disabled={disabled} onValueCommit={value => editPage(index, { disabled: value === true })} /></FieldRow>
                    <div className="industrial-workspace-actions"><Button size="sm" disabled={disabled || index === 0} onClick={() => movePage(index, -1)} aria-label={`上移驾驶舱导航 ${index + 1}`}>上移</Button><Button size="sm" disabled={disabled || index + 1 === pages.length} onClick={() => movePage(index, 1)} aria-label={`下移驾驶舱导航 ${index + 1}`}>下移</Button><Button size="sm" disabled={disabled} onClick={() => edit({ cockpitPages: pages.filter((_, current) => current !== index) })}>移除驾驶舱导航 {index + 1}</Button></div>
                </fieldset>)}<Button size="sm" disabled={disabled} onClick={() => edit({ cockpitPages: [...pages, { label: '总览', action: 'overview' }] })}>添加驾驶舱导航</Button>
            </section>}
            {field('panelSide', '面板位置', 'select', { options: [{ value: 'left', label: '左侧目录' }, { value: 'right', label: '右侧详情' }] })}
            {field('defaultWorkspace', '默认工作区', 'select', { options: workspaceOptions })}{field('process', '默认工序引用')}{field('feature', '默认工序功能')}{field('syncRoute', '同步页面地址', 'boolean')}
            <FieldRow label="看板趋势范围"><Select label="场景工作台 看板趋势范围" value={String(option.dashboardDays || 30)} disabled={disabled} options={[{ value: '7', label: '7 天' }, { value: '30', label: '30 天' }]} onValueChange={value => edit({ dashboardDays: Number(value) })} /></FieldRow>
            {['productionRef', 'trackerRef', 'patrolRef', 'cadRef', 'walkRef', 'lightingRef'].map((key, index) => field(key, ['生产流程引用', '跟踪组件引用', '巡检组件引用', 'CAD 来源引用', '漫游组件引用', '照明组件引用'][index]))}
            {['overview', 'detail'].map((key, index) => <FieldRow key={key} label={['总览保存视角', '详情保存视角'][index]}><ValueField definition={{ label: '场景工作台 保存视角 ' + key, kind: 'text' }} value={record(option.cameraPresetRefs)[key]} disabled={disabled} onValueCommit={value => edit({ cameraPresetRefs: { ...record(option.cameraPresetRefs), [key]: value } })} /></FieldRow>)}
            {field('footerText', '页脚说明')}
            <section className="workspace-binding-list" aria-label="工作台组件绑定"><h4>原生组件联动</h4>{bindings.map((binding, index) => <fieldset key={index}><legend>绑定 {index + 1}</legend>
                <Select label={`工作台绑定${index + 1} 工作区`} value={binding.workspace} disabled={disabled} options={[...workspaceOptions, { value: 'monitor', label: '监控工作区' }]} onValueChange={workspace => editBinding(index, { workspace: workspace as WorkspaceBinding['workspace'] })} />
                <Select label={`工作台绑定${index + 1} 角色`} value={binding.role} disabled={disabled} options={roleOptions} onValueChange={role => editBinding(index, { role: role as WorkspaceBinding['role'] })} />
                <Select label={`工作台绑定${index + 1} 组件`} value={binding.componentId || 'choose'} disabled={disabled} options={[{ value: 'choose', label: '选择页面组件', disabled: true }, ...bindable.map(item => ({ value: item.id, label: `${String(item.chartConfig?.title || item.key || item.id)} · ${item.id}` })), ...(binding.componentId && !bindable.some(item => item.id === binding.componentId) ? [{ value: binding.componentId, label: '当前引用：' + binding.componentId }] : [])]} onValueChange={componentId => editBinding(index, { componentId })} />
                {(['process', 'metricRef', 'groupRef', 'seriesGroupRef', 'seriesRef'] as const).map((key, current) => <FieldRow key={key} label={['所属工序', '指标引用', '来源分组', '序列分组', '序列引用'][current]}><ValueField definition={{ label: `工作台绑定${index + 1} ${key}`, kind: 'text' }} value={binding[key]} disabled={disabled} onValueCommit={value => editBinding(index, { [key]: value === '' ? undefined : value } as Partial<WorkspaceBinding>)} /></FieldRow>)}
                {bindingContainer(binding, index, 'overlayId', '浮层组件', 'OverlayContainer')}{bindingContainer(binding, index, 'containerId', '页签容器', 'TabsContainer')}
                <FieldRow label="真实页签"><ValueField definition={{ label: `工作台绑定${index + 1} tabKey`, kind: 'text' }} value={binding.tabKey} disabled={disabled} onValueCommit={value => editBinding(index, { tabKey: value === '' ? undefined : String(value) })} /></FieldRow>
                <Button size="sm" disabled={disabled} onClick={() => edit({ workspaceBindings: bindings.filter((_, current) => current !== index) })}>移除绑定 {index + 1}</Button>
            </fieldset>)}<Button size="sm" disabled={disabled} onClick={() => edit({ workspaceBindings: [...bindings, { componentId: '', workspace: String(option.defaultWorkspace || 'operations'), role: 'entities' }] })}>添加组件绑定</Button></section>
            <p className="muted">工作台使用页面中的实际组件、容器和场景来源。联动只改变运行画面，保存保留作者配置；业务写入仍按当前会话权限执行。</p>
        </>}
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
