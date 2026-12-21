import { useState } from 'react';
import { activeContainerTab, containerTabs, findComponentById, readPath, record, writePath, type DataRecord, type ScreenComponent } from '@w3d/screen-core';
import { Button, CommitTextField, FieldRow, ValueField, type ValueFieldDefinition } from '@w3d/ui';
import type { ScreenInspectorProps } from '../../types';
import { StructuredFields } from '../Structured';
import { insightThemeOptions } from '../../charts/analysis/themes';
import './style.css';

const options = (items: [string, string][]) => items.map(([value, label]) => ({ value, label }));
export function ContainerInspector({ component, session, disabled }: ScreenInspectorProps) {
    const [error, setError] = useState(''), tabs = containerTabs(component), config = record(component.containerConfig);
    const update = (label: string, change: (draft: ScreenComponent) => void) => {
        try {
            if (findComponentById(session.getSnapshot().document, component.id) !== component) throw Error('容器配置已变化，请重新选择');
            session.updateComponent(component.id, change, { label }); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '修改容器失败'); }
    };
    const field = (label: string, path: string, kind: ValueFieldDefinition['kind'], choices?: ValueFieldDefinition['options'], min?: number, max?: number, scope: 'option' | 'containerConfig' = 'option') => <FieldRow label={label} key={scope + '.' + path}><ValueField
        definition={{ label: '容器 ' + label, kind, options: choices, min, max }} value={scope === 'containerConfig' && path === 'overflow' && config.overflow === 'scroll' ? 'auto' : readPath(scope === 'option' ? component.option : config, path.split('.'))} disabled={disabled}
        onValueCommit={value => update('修改容器' + label, draft => { const target = scope === 'option' ? draft.option : record(draft.containerConfig); writePath(target, path.split('.'), value); if (scope === 'containerConfig') draft.containerConfig = target; })} /></FieldRow>;
    const tabOptions = tabs.map(tab => ({ value: tab.key, label: tab.label }));
    return <div className="screen-container-inspector">
        <section><h3>容器内容</h3>
            {field('标题', 'heading', 'text')}{field('主题', 'themePreset', 'select', insightThemeOptions)}
            {field('密度', 'density', 'select', options([['compact', '紧凑'], ['standard', '标准'], ['comfortable', '宽松']]))}
            {component.key === 'TabsContainer' ? <>
                {tabs.map(tab => <div key={tab.key} className="screen-container-inspector__tab"><CommitTextField label={'页签名称 ' + tab.label} value={tab.label} disabled={disabled}
                    onValueCommit={value => update('重命名容器页签', draft => { const target = containerTabs(draft).find(item => item.key === tab.key); if (target) target.label = value; })} />
                    <Button size="sm" variant="ghost" disabled={disabled || tabs.length <= 1} aria-label={'移除页签 ' + tab.label} onClick={() => update('移除容器页签', draft => {
                        const remaining = containerTabs(draft).filter(item => item.key !== tab.key);
                        draft.option.tabs = remaining;
                        for (const child of draft.childrenList || []) if (child.containerSlot === tab.key) child.containerSlot = remaining[0].key;
                        if (draft.option.activeTab === tab.key) draft.option.activeTab = remaining[0].key;
                    })}>移除</Button></div>)}
                <Button size="sm" disabled={disabled} onClick={() => update('添加容器页签', draft => {
                    const tabs = containerTabs(draft); let index = tabs.length + 1;
                    while (tabs.some(tab => tab.key === `tab-${index}`)) index++;
                    const key = `tab-${index}`; draft.option.tabs = [...tabs, { key, label: `页签 ${index}` }]; draft.option.activeTab = key;
                })}>添加页签</Button>
                <FieldRow label="初始／编辑页签"><ValueField definition={{ label: '容器 初始／编辑页签', kind: 'select', options: tabOptions }} value={activeContainerTab(component)} disabled={disabled}
                    onValueCommit={value => update('切换容器编辑页签', draft => { draft.option.activeTab = value; })} /></FieldRow>
                {(component.childrenList || []).map(child => <FieldRow key={child.id} label={String(child.chartConfig?.title || child.key)}><ValueField
                    definition={{ label: '子组件页签 ' + (child.chartConfig?.title || child.key), kind: 'select', options: tabOptions }} value={tabs.some(tab => tab.key === child.containerSlot) ? child.containerSlot : tabs[0]?.key} disabled={disabled}
                    onValueCommit={value => update('调整子组件所属页签', draft => { draft.childrenList!.find(item => item.id === child.id)!.containerSlot = value; })} /></FieldRow>)}
                <p>新拖入的组件进入当前页签。移除页签时，内容保留并转移至第一项。</p>
            </> : <>
                {field('呈现方式', 'presentation', 'select', options([['inline', '内嵌'], ['drawer', '抽屉'], ['modal', '弹窗']]))}
                {field('显示打开按钮', 'showTrigger', 'boolean')}{component.option.showTrigger !== false && field('按钮文字', 'triggerLabel', 'text')}
                {field('初始打开', 'open', 'boolean')}{field('点击遮罩关闭', 'maskClosable', 'boolean')}
                <p>编辑器直接编辑浮层内容；预览中通过按钮或事件打开，Esc 或关闭按钮可退出。</p>
            </>}
            <p>隐藏内容时卸载子组件，保留配置、数据和绑定；再次显示时重新挂载。联动组沿用当前页面作用域。</p>
        </section>
        <section><h3>容器外观</h3>
            <details><summary>容器外观与高级布局</summary><StructuredFields label="容器" value={component.containerConfig} disabled={disabled} change={value => update('修改容器外观与布局', draft => { draft.containerConfig = record(value) as DataRecord; })} /></details>
        </section>
        {error && <p className="form-error" role="alert">{error}</p>}
    </div>;
}
