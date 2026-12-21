import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, Input } from '@w3d/ui';
import type { W3DComponent } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../../runtime/State.js';
import { filterSelectionTree, selectionNames, selectionRows, selectionTree, toggleSelection, type SelectionModel } from './data.js';
import { SelectionTree } from './Tree.js';

interface Model extends SelectionModel, RuntimeEvents {}
const events = ['loadStart', 'loadProgress', 'loadComplete', 'loaded', 'loadError'] as const;
const read = (instance: Model | null) => ({ nodes: selectionTree(instance), loading: instance?.isLoading === true, error: String(instance?.loadError || '') });
export function MeshNamePicker({ component, runtime, selected, groups = true, disabled = false, onConfirm, onClose }: { component: W3DComponent; runtime: W3DRuntime | null; selected: unknown[]; groups?: boolean; disabled?: boolean; onConfirm(value: unknown[]): void | Promise<void>; onClose(): void }) {
    const [values, setValues] = useState([...selected]), [query, setQuery] = useState(''), [expanded, setExpanded] = useState(new Set<string>()), [active, setActive] = useState(''), [limit, setLimit] = useState(300), [error, setError] = useState(''), [confirming, setConfirming] = useState(false), mounted = useRef(false);
    const model = useRuntimeState<Model, ReturnType<typeof read>>(runtime, component.name, events, read), nodes = filterSelectionTree(model.data.nodes, query), rows = selectionRows(nodes, expanded, Boolean(query));
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
    useEffect(() => { setExpanded(new Set()); setActive(''); setLimit(300); }, [model.instance, model.data.nodes]);
    const confirm = async () => { setConfirming(true); setError(''); try { await onConfirm([...values]); if (mounted.current) onClose(); } catch (reason) { if (mounted.current) setError(reason instanceof Error ? reason.message : '选择保存失败'); } finally { if (mounted.current) setConfirming(false); } };
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title={groups ? '选择 Mesh / Group' : '选择交互 Mesh'} description="选择只修改当前草稿，确定后提交名称列表。" className="w3dr-mesh-selection-modal"><div className="w3dr-device-actions"><Input aria-label="搜索 Mesh 或 Group" placeholder="搜索 Mesh 或 Group…" value={query} onChange={event => { setQuery(event.target.value); setLimit(300); }} /><Button size="sm" disabled={disabled || confirming} onClick={() => setValues(selectionNames(nodes, groups))}>全选筛选结果</Button><Button size="sm" disabled={disabled || confirming} onClick={() => setValues([])}>清空 Mesh 选择</Button></div>
        {!groups && <p className="w3dr-property-message">交互模式按 Mesh 名称保存，Group 用于浏览层级。</p>}
        <div className="w3dr-mesh-selection-body">{model.data.loading ? <p role="status">模型加载中…</p> : model.data.error ? <p role="alert" className="w3dr-error">{model.data.error}</p> : !nodes.length ? <p>{query ? '没有匹配的 Mesh / Group' : '未找到任何 Mesh'}</p> : <SelectionTree nodes={nodes} selected={values} expanded={expanded} active={active} search={Boolean(query)} groups={groups} disabled={disabled || confirming} limit={limit} toggle={name => setValues(previous => toggleSelection(previous, name))} select={setActive} expand={id => { const next = new Set(expanded); if (next.has(id)) next.delete(id); else next.add(id); setExpanded(next); }} />}{rows.length > limit && <Button size="sm" onClick={() => setLimit(value => value + 300)}>显示更多 Mesh 节点</Button>}</div>
        {error && <p role="alert" className="w3dr-error">{error}</p>}<footer className="w3dr-mesh-selection-footer"><span>已选：{values.length}</span><div className="w3dr-dialog-actions"><Button onClick={onClose}>取消 Mesh 选择</Button><Button variant="primary" disabled={disabled || confirming || model.data.loading || Boolean(model.data.error)} onClick={() => void confirm()}>{confirming ? '正在保存…' : '确定 Mesh 选择'}</Button></div></footer>
    </DialogContent></Dialog>;
}
