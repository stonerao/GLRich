import { useState } from 'react';
import { record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { normalizeW3DProject } from '@w3d/editor-w3d-react/core';
import { listRuntimeComponents } from '@w3d/editor-w3d-react/host';
import { Button, FieldRow, Select, ValueField } from '@w3d/ui';
import { getSceneComponentsFromProjectData, normalizeLayerValue, normalizeLayerVisibilitySync, normalizeSceneComponentInfo, type W3DSceneComponentInfo } from './layer-visibility';
import { useEmbeddedScenes } from './scope';
import { assertEmbeddedSceneWritable } from './write-guard';

export function SceneLayerBindings({ component, session, view = session, disabled }: { component: ScreenComponent; session: ScreenSession; view?: ScreenSession; disabled?: boolean }) {
    const scenes = useEmbeddedScenes(), saved = getSceneComponentsFromProjectData(component.option.projectData);
    const signature = JSON.stringify([component.id, component.option.projectSource, saved]);
    const [catalog, setCatalog] = useState<{ signature: string; runtime: ReturnType<NonNullable<typeof scenes>['runtime']>; components: W3DSceneComponentInfo[]; message: string } | null>(null);
    const [error, setError] = useState('');
    const sync = normalizeLayerVisibilitySync(component.option.layerVisibilitySync, { keepEmptyItems: true });
    const runtime = scenes?.runtime(component.id), live = catalog?.signature === signature && catalog.runtime === runtime ? catalog : null;
    const available = new Map(saved.map(item => [item.componentId, item]));
    for (const item of live?.components || []) available.set(item.componentId, item);
    const choices = new Map(available);
    for (const item of sync.items) if (item.componentId && !choices.has(item.componentId)) choices.set(item.componentId, { componentId: item.componentId, componentName: item.componentName || item.componentId, componentType: item.componentType || '' });
    const options = [...choices.values()].map(item => ({ value: item.componentId, label: item.componentName + (item.componentType ? ' · ' + item.componentType : '') + ' (' + item.componentId + ')' + (available.has(item.componentId) ? '' : ' · ID 未找到，可能按名称匹配') }));
    const change = (apply: (value: DataRecord, items: unknown[]) => void) => {
        try {
            const current = assertEmbeddedSceneWritable(session, view, component.id, { disabled });
            if (current.option.editMode === true && current.option.readonly !== true && !current.option.projectSource) throw Error('请先退出三维内联编辑');
            if (current.option.layerVisibilitySync !== component.option.layerVisibilitySync || current.option.projectData !== component.option.projectData || current.option.projectSource !== component.option.projectSource) throw Error('场景或楼层绑定已变化，请重新操作');
            session.updateComponent(component.id, draft => {
                const value = { ...record(draft.option.layerVisibilitySync) }, items = Array.isArray(value.items) ? [...value.items] : [];
                apply(value, items); value.items = items; draft.option.layerVisibilitySync = value;
            }, { label: '修改三维楼层联动' });
            setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '修改楼层联动失败'); }
    };
    const patch = (index: number, value: DataRecord) => change((_sync, items) => { items[index] = { ...record(items[index]), ...value }; });
    const refresh = () => {
        const current = scenes?.runtime(component.id);
        if (!current?.getScene()) { setCatalog({ signature, runtime: current, components: [], message: '场景尚未就绪，当前显示已保存的组件。' }); return; }
        try {
            const document = normalizeW3DProject(record(component.option.projectData));
            const result = listRuntimeComponents({ getSnapshot: () => ({ document }) }, current);
            const components = (Array.isArray(result.components) ? result.components : []).map(normalizeSceneComponentInfo).filter((item): item is W3DSceneComponentInfo => item !== null);
            setCatalog({ signature, runtime: current, components, message: result.success ? '已刷新运行场景组件。' : '场景尚未就绪，当前显示已保存的组件。' });
        } catch (reason) { setCatalog({ signature, runtime: current, components: [], message: reason instanceof Error ? reason.message : '读取运行场景失败' }); }
    };
    return <details><summary>楼层可见性</summary>
        <FieldRow label="跟随二维显示层"><ValueField definition={{ label: '跟随二维显示层', kind: 'boolean' }} value={sync.enabled} disabled={disabled} onValueCommit={enabled => change(value => { value.enabled = enabled === true; })} /></FieldRow>
        <p className="muted">0 层始终显示；二维显示层为 0 时显示全部。保留场景原有隐藏状态。</p>
        <div className="scene-source-actions"><Button size="sm" variant="secondary" disabled={disabled} onClick={refresh}>刷新三维组件</Button><Button size="sm" disabled={disabled} onClick={() => change((_value, items) => { items.push({ componentId: '', componentName: '', componentType: '', layer: 0 }); })}>添加绑定</Button></div>
        <p className="muted">已配置 {sync.items.length} 个绑定 · 可选 {available.size} 个场景组件</p>
        {live?.message && <p className="muted" role="status">{live.message}</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        {!sync.items.length && <p className="muted">暂无三维组件层级绑定。</p>}
        {sync.items.map((item, index) => <section className="scene-layer-binding" aria-label={'楼层绑定 ' + (index + 1)} key={index}>
            <div className="scene-source-actions"><strong>绑定 {index + 1}</strong><Button size="sm" variant="ghost" disabled={disabled} aria-label={'删除绑定 ' + (index + 1)} onClick={() => change((_value, items) => { items.splice(index, 1); })}>删除</Button></div>
            <FieldRow label="三维组件"><Select label={'绑定 ' + (index + 1) + ' 的三维组件'} value={item.componentId} placeholder="选择三维组件" options={options} disabled={disabled} onValueChange={id => {
                const selected = choices.get(id); if (selected) patch(index, { componentId: selected.componentId, componentName: selected.componentName, componentType: selected.componentType });
            }} /></FieldRow>
            {item.componentId && <Button size="sm" variant="ghost" disabled={disabled} aria-label={'清除绑定 ' + (index + 1) + ' 的组件'} onClick={() => patch(index, { componentId: '', componentName: '', componentType: '' })}>清除组件</Button>}
            <FieldRow label="显示层级"><ValueField definition={{ label: '绑定 ' + (index + 1) + ' 的显示层级', kind: 'number', min: 0, step: 1 }} disabled={disabled} value={item.layer} onValueCommit={layer => patch(index, { layer: normalizeLayerValue(layer) })} /></FieldRow>
        </section>)}
    </details>;
}
