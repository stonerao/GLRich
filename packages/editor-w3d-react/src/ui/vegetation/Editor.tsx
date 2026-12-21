import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, FieldRow, Input, Select } from '@w3d/ui';
import { asRecord, type Config, type W3DComponent, type W3DProject, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { AssetPickerRequest } from '../ResourcePicker.js';
import { ComponentReference } from '../references/Select.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';
import { atlasModes, hiddenTrees, vegetationDraft, type TreeRecord } from './data.js';
import { VegetationSettings } from './Settings.js';

interface VegetationInstance extends RuntimeEvents { getStatus(): Config; getInstances(query?: { search?: string; offset?: number; limit?: number }): TreeRecord[]; reload(): Promise<unknown> }
const events = ['ready', 'loadError', 'visibilityChange'] as const;
export function VegetationEditor({ component, project, session, runtime, openAsset }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null; openAsset(request: AssetPickerRequest): void }) {
    const [query, setQuery] = useState(''), [offset, setOffset] = useState(0), [selected, setSelected] = useState<string[]>([]), [editing, setEditing] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), ticket = useRef(0), mounted = useRef(false);
    const read = useCallback((instance: VegetationInstance | null) => ({ status: instance?.getStatus() || {}, rows: instance?.getInstances({ search: query, offset, limit: 30 }) || [] }), [query, offset]);
    const { instance, data } = useRuntimeState<VegetationInstance, { status: Config; rows: TreeRecord[] }>(runtime, component.name, events, read), config = vegetationDraft(component.config), atlas = asRecord(config.atlas), disabled = component.locked;
    useEffect(() => { mounted.current = true; setBusy(false); return () => { mounted.current = false; ticket.current++; }; }, [instance]);
    useEffect(() => {
        if (!instance) return;
        const select = (payload: unknown) => { const row = asRecord(payload); if (typeof row.id === 'string') { setSelected([row.id]); setQuery(row.id); setOffset(0); } };
        instance.on('instanceSelected', select); return () => { instance.off('instanceSelected', select); };
    }, [instance]);
    const current = () => { const target = session.getSnapshot().document.components.find(item => item.id === component.id); if (!target) throw new Error('植被组件已移除'); return target; };
    const commit = (patch: Config): boolean => { try { session.execute({ type: 'update_component', id: component.id, config: patch }); setError(''); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : '保存植被配置失败'); return false; } };
    const visibility = (visible: boolean) => { try { commit({ hiddenIds: hiddenTrees(current().config, selected, visible) }); } catch (reason) { setError(reason instanceof Error ? reason.message : '修改显隐失败'); } };
    const regenerate = async () => {
        const turn = ++ticket.current; setBusy(true); setError('');
        try { if (!instance || current().locked || runtime?.getScene()?.componentManager.get(current().name) !== instance as unknown) throw new Error('植被尚未就绪或已锁定'); await instance.reload(); }
        catch (reason) { if (mounted.current && turn === ticket.current) setError(reason instanceof Error ? reason.message : '重新生成失败'); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    const pick = (field: 'treeUrl' | 'atlas.url') => openAsset({ componentId: component.id, field, category: field === 'treeUrl' ? 'model' : 'texture', label: field === 'treeUrl' ? '树模型' : '树冠图集', currentValue: String(field === 'treeUrl' ? config.treeUrl : atlas.url || '') });
    const status = data.status, rows = data.rows;
    return <section className="w3dr-vegetation-editor" aria-label="植被配置">{error && <p role="alert" className="w3dr-error">{error}</p>}<p role={status.error ? 'alert' : 'status'} className={status.error ? 'w3dr-error' : 'w3dr-vegetation-status'}>{status.error ? String(status.error) : status.waitingReason ? String(status.waitingReason) : status.loading ? '正在构建植被…' : String(status.trees || 0) + ' 棵树 · 近景 ' + String(status.near || 0) + ' · 隐藏 ' + String(status.hidden || 0)}</p>
        <FieldRow label="厂区模型"><ComponentReference label="植被厂区模型" type="ModelLoader" value={config.factoryModelRef} components={project.components} disabled={disabled} onChange={value => commit({ factoryModelRef: value })} /></FieldRow>
        <FieldRow label="树模型资源"><Input aria-label="树模型资源" key={String(config.treeUrl)} defaultValue={String(config.treeUrl)} disabled={disabled} placeholder="asset://… 或模型资源 URL" onBlur={event => { if (event.target.value !== config.treeUrl) commit({ treeUrl: event.target.value }); }} /><Button size="sm" disabled={disabled} onClick={() => pick('treeUrl')}>选择树模型</Button></FieldRow>
        <FieldRow label="树冠图集"><Select label="树冠图集" value={String(atlas.mode)} options={atlasModes} disabled={disabled} onValueChange={value => commit({ atlas: { mode: value } })} /></FieldRow>
        {atlas.mode === 'asset' && <FieldRow label="12 视角图集资源"><Input aria-label="12 视角图集资源" key={String(atlas.url)} defaultValue={String(atlas.url || '')} disabled={disabled} onBlur={event => { if (event.target.value !== atlas.url) commit({ atlas: { url: event.target.value } }); }} /><Button size="sm" disabled={disabled} onClick={() => pick('atlas.url')}>选择图集</Button></FieldRow>}
        <div className="w3dr-vegetation-actions"><Button size="sm" disabled={disabled} onClick={() => setEditing(true)}>编辑分布、LOD 与阴影</Button><Button size="sm" disabled={disabled || busy || !instance} onClick={() => void regenerate()}>{busy ? '正在生成…' : '重新生成'}</Button></div>
        <FieldRow label="树木 ID 或编号"><Input type="search" aria-label="树木 ID 或编号" placeholder="tree:0" value={query} onChange={event => { setQuery(event.target.value); setOffset(0); }} /></FieldRow>
        <div className="w3dr-vegetation-actions"><Button size="sm" disabled={disabled || !selected.length || !status.ready} onClick={() => visibility(false)}>隐藏所选</Button><Button size="sm" disabled={disabled || !selected.length || !status.ready} onClick={() => visibility(true)}>显示所选</Button><Button size="sm" disabled={disabled} onClick={() => commit({ hiddenIds: [] })}>恢复全部</Button></div>
        <div className="w3dr-vegetation-trees" role="group" aria-label="逐树列表">{rows.map(row => <label key={row.id}><Checkbox aria-label={'选择树木 ' + row.id} checked={selected.includes(row.id)} onCheckedChange={value => setSelected(previous => value === true ? [...previous, row.id] : previous.filter(id => id !== row.id))} /><span>{row.id} · {row.visible ? '显示' : '隐藏'}<small>{row.position.map(value => value.toFixed(1)).join(', ')}</small></span></label>)}{!rows.length && <p className="w3dr-property-message">没有匹配的树木</p>}</div>
        <div className="w3dr-vegetation-actions"><Button size="sm" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - 30))}>上一页</Button><Button size="sm" disabled={rows.length < 30} onClick={() => setOffset(offset + 30)}>下一页</Button></div>
        {editing && <VegetationSettings component={component} session={session} ready={status.ready === true} readInstances={() => { if (!instance || !instance.getStatus().ready) throw new Error('植被尚未就绪'); return instance.getInstances(); }} onClose={() => setEditing(false)} />}
    </section>;
}
