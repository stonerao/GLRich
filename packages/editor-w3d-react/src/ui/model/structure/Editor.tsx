import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button, Checkbox, Dialog, DialogContent, Input } from '@w3d/ui';
import type { W3DComponent, W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../../runtime/State.js';
import { meshVisibilityPatch, structureChecked, structureRows, type MeshVisibility, type StructureNode } from './data.js';

interface ModelInstance extends RuntimeEvents { getModelStructureTree(): StructureNode[]; getMeshesInfo(): MeshVisibility[]; isLoading?: boolean }
const events = ['loadStart', 'loadComplete', 'loadError', 'meshVisibilityChanged', 'configUpdated'] as const;
const read = (instance: ModelInstance | null) => ({ nodes: instance?.getModelStructureTree() || [], meshes: (instance?.getMeshesInfo() || []).map(mesh => ({ name: mesh.name, visible: mesh.visible !== false, uuid: mesh.uuid })), loading: instance?.isLoading === true });
export function ModelStructure({ component, session, runtime }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const canvasSelection = useSyncExternalStore(session.subscribe, session.getSnapshot).canvasSubSelection;
    const model = useRuntimeState<ModelInstance, ReturnType<typeof read>>(runtime, component.name, events, read), [query, setQuery] = useState(''), [expanded, setExpanded] = useState<Set<string> | null>(null), [selected, setSelected] = useState(''), [modal, setModal] = useState(false), [error, setError] = useState('');
    useEffect(() => { setExpanded(null); setSelected(''); setError(''); }, [component.id, model.instance, model.data.nodes]);
    useEffect(() => { if (canvasSelection?.componentId === component.id && canvasSelection.targetType === 'mesh') { const row = structureRows(model.data.nodes, null).find(row => row.node.isMesh && row.node.name === canvasSelection.targetId); if (row) setSelected(row.key); } }, [canvasSelection, component.id, model.data.nodes]);
    const allRows = structureRows(model.data.nodes, null), active = allRows.find(row => row.key === selected), visible = model.data.meshes.filter(mesh => mesh.visible).length, rows = structureRows(model.data.nodes, expanded, query);
    const commit = (names: string[], visibility: boolean | Set<string>) => {
        try { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (!current) throw new Error('模型组件已移除'); session.execute({ type: 'update_component', id: component.id, config: meshVisibilityPatch(current.config, names, visibility) }); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '网格显隐保存失败'); }
    };
    const toggle = (key: string) => { const next = new Set(expanded || allRows.map(row => row.key)); if (next.has(key)) next.delete(key); else next.add(key); setExpanded(next); };
    const selectNode = (row: typeof allRows[number]) => { setSelected(row.key); session.setCanvasSubSelection(row.node.isMesh ? { componentId: component.id, targetType: 'mesh', targetId: row.node.name } : null); };
    const content = <><div className="w3dr-device-actions"><Input aria-label="搜索模型结构" placeholder="搜索 Mesh / Group" value={query} onChange={event => setQuery(event.target.value)} /><Button size="sm" onClick={() => setExpanded(null)}>全部展开</Button><Button size="sm" onClick={() => setExpanded(new Set())}>全部收起</Button><Button size="sm" disabled={component.locked || !model.data.meshes.length} onClick={() => commit(model.data.meshes.map(mesh => mesh.name), true)}>全部显示</Button><Button size="sm" disabled={component.locked || !model.data.meshes.length} onClick={() => commit(model.data.meshes.map(mesh => mesh.name), false)}>全部隐藏</Button></div>
        <p role="status" className="w3dr-property-message">{model.data.meshes.length} 个 Mesh · 当前显示 {visible} 个{model.data.loading ? ' · 加载中' : ''}</p>{error && <p role="alert" className="w3dr-error">{error}</p>}
        <div className="w3dr-device-actions"><span>当前选中：{active?.node.name || '未选中'}</span><Button size="sm" disabled={component.locked || !active?.node.meshNames.length} onClick={() => { if (active) commit(model.data.meshes.map(mesh => mesh.name), new Set(active.node.meshNames)); }}>隐藏其他物体</Button></div>
        {!model.instance ? <p className="w3dr-property-message">模型未加载，无法展示结构树。</p> : !rows.length ? <p className="w3dr-property-message">{query ? '没有匹配的模型节点。' : '当前模型没有可展示的节点。'}</p> : <ul className="w3dr-device-tree w3dr-model-structure-tree" aria-label="模型结构节点">{rows.map(row => <li key={row.key} className="w3dr-device-node" style={{ paddingInlineStart: Math.min(row.depth, 12) * 12 }}>
            {row.node.children.length ? <Button size="sm" variant="ghost" aria-label={(expanded === null || expanded.has(row.key) ? '收起 ' : '展开 ') + row.node.name} aria-expanded={expanded === null || expanded.has(row.key)} onClick={() => toggle(row.key)}>{expanded === null || expanded.has(row.key) ? '▾' : '▸'}</Button> : <span className="w3dr-device-spacer" />}
            <Checkbox aria-label={'显示节点 ' + row.node.name + ' (' + row.key + ')'} disabled={component.locked || !row.node.meshNames.length} checked={structureChecked(row.node, model.data.meshes)} onCheckedChange={() => commit(row.node.meshNames, structureChecked(row.node, model.data.meshes) !== true)} /><Button size="sm" variant="ghost" className="w3dr-device-label" aria-pressed={selected === row.key} onClick={() => selectNode(row)}>{row.node.name}</Button><small>{row.node.type}</small>
        </li>)}</ul>}
        <p className="w3dr-property-message">显示设置写入模型 mesh 配置，可撤销。网格按 SDK 名称寻址，组操作作用于其真实后代网格。</p></>;
    return <section aria-label="模型结构控制">{!modal && <><div className="w3dr-device-actions"><strong>模型结构</strong><Button size="sm" onClick={() => setModal(true)}>弹窗展示</Button></div>{content}</>}{modal && <Dialog open onOpenChange={setModal}><DialogContent title="模型结构展示控制" description="搜索和选择模型实际节点，控制组与网格显隐。" className="w3dr-model-structure-modal">{content}<div className="w3dr-dialog-actions"><Button onClick={() => setModal(false)}>关闭模型结构</Button></div></DialogContent></Dialog>}</section>;
}
