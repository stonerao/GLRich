import { useRef, useState } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { W3DComponent, W3DSession } from '../../core/index.js';
import { floorConfiguration, prepareFloorRows, type FloorRow } from '../../core/floors.js';
import { FloorCard } from './Row.js';
import type { FloorRuntime } from './runtime.js';

const domain = (component: W3DComponent) => [component.config.floorMap, component.config.floorOrder, component.config.customOffsets, component.config.selectedLoaderId];
export function FloorSettings({ component, session, state, onClose }: { component: W3DComponent; session: W3DSession; state: FloorRuntime; onClose(): void }) {
    const baseline = useRef(domain(component)), baseConfig = useRef(component.config), [rows, setRows] = useState<FloorRow[]>(() => prepareFloorRows(component.config)), [checked, setChecked] = useState<string[]>([]), [expanded, setExpanded] = useState<string[]>([]), [changes, setChanges] = useState(0), [savedAt, setSavedAt] = useState(''), [error, setError] = useState('');
    const disabled = component.locked, dirty = changes > 0;
    const change = (next: FloorRow[]) => { setRows(next); setChanges(value => value + 1); setError(''); };
    const toggle = (key: string, values: string[], set: (next: string[]) => void) => set(values.includes(key) ? values.filter(value => value !== key) : [...values, key]);
    const reset = () => { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (!current) return; baseline.current = domain(current); baseConfig.current = current.config; setRows(prepareFloorRows(current.config)); setChanges(0); setChecked([]); setExpanded([]); setError(''); };
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current) throw new Error('楼层组件已移除');
            if (domain(current).some((value, index) => value !== baseline.current[index])) throw new Error('楼层配置或关联模型已被其他操作修改，请重新载入后编辑');
            session.execute({ type: 'update_floors', id: component.id, config: floorConfiguration(rows, baseConfig.current, current.config.selectedLoaderId ? String(current.config.selectedLoaderId) : null) });
            reset(); setSavedAt(new Date().toLocaleTimeString('zh-CN', { hour12: false }));
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存楼层失败'); }
    };
    const add = () => { const numbers = rows.map(row => parseInt(row.index)).filter(Number.isFinite), index = String(numbers.length ? Math.max(...numbers) + 1 : 1), key = crypto.randomUUID(); change([...rows, { key, index, source: null, raw: null, meshes: [], animate: true }]); setExpanded(previous => [...previous, key]); };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="楼层爆炸图设置" description="楼层与对象选择先保留在草稿中。保存后一次应用，可整体撤销；预览操作使用已保存配置。" className="w3dr-floor-settings">
        <div className="w3dr-floor-toolbar"><Button size="sm" disabled={disabled} onClick={add}>添加楼层</Button><Button size="sm" disabled={disabled || !state.tree.length} onClick={() => { const next = state.tree.map((node, index) => ({ key: crypto.randomUUID(), index: String(index + 1), source: null, raw: null, meshes: [node.name], animate: true })); change(next); setExpanded(next.map(row => row.key)); setChecked([]); }}>默认楼层</Button><Button size="sm" disabled={!rows.length} onClick={() => setChecked(rows.map(row => row.key))}>全选楼层</Button><Button size="sm" disabled={!checked.length} onClick={() => setChecked([])}>清空选择</Button><Button size="sm" disabled={disabled || !checked.length} onClick={() => { const enable = rows.some(row => checked.includes(row.key) && !row.animate); change(rows.map(row => checked.includes(row.key) ? { ...row, animate: enable } : row)); }}>选中动画</Button><Button size="sm" variant="danger" disabled={disabled || !checked.length} onClick={() => { change(rows.filter(row => !checked.includes(row.key))); setChecked([]); }}>删除选中</Button><Button size="sm" disabled={disabled || rows.length < 2} onClick={() => change([...rows].reverse())}>反向顺序</Button><Button size="sm" disabled={state.busy || !state.ready || (state.status.state !== 'exploded' && (disabled || !state.status.indices.length))} onClick={() => void state.run(state.status.state === 'exploded' ? 'reset' : 'start')}>{state.status.state === 'exploded' ? '重置预览' : '预览已保存配置'}</Button><Button size="sm" onClick={state.refresh}>刷新模型结构</Button></div>
        <p role="status" className="w3dr-property-message">{dirty ? '未保存（' + changes + '）' : savedAt ? '最近保存 ' + savedAt : '已保存'} · {rows.length} 层，{rows.filter(row => row.meshes.length).length} 层已选对象</p>
        {(error || state.error) && <p role="alert" className="w3dr-error">{error || state.error}</p>}
        <div className="w3dr-floor-settings-body">{!rows.length && <p className="w3dr-property-message">暂无楼层配置，添加楼层或按模型一级对象生成默认楼层。</p>}{rows.map((row, index) => <FloorCard key={row.key} row={row} tree={state.tree} expanded={expanded.includes(row.key)} checked={checked.includes(row.key)} disabled={disabled} selected={state.status.selected === row.index} canPreview={!dirty && !disabled && !state.busy && state.status.indices.includes(row.index)} first={index === 0} last={index === rows.length - 1}
            change={next => change(rows.map(value => value.key === row.key ? next : value))} toggleExpanded={() => toggle(row.key, expanded, setExpanded)} toggleChecked={() => toggle(row.key, checked, setChecked)} move={direction => { const next = [...rows]; [next[index], next[index + direction]] = [next[index + direction], next[index]]; change(next); }} remove={() => { change(rows.filter(value => value.key !== row.key)); setChecked(checked.filter(key => key !== row.key)); }} preview={() => void state.run('select', row.index)} />)}</div>
        <div className="w3dr-dialog-actions"><Button onClick={reset}>重新载入设置</Button><Button onClick={onClose}>{dirty ? '取消草稿' : '关闭'}</Button><Button variant="primary" disabled={disabled || !dirty} onClick={save}>保存楼层配置</Button></div>
    </DialogContent></Dialog>;
}
