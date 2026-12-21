import { useCallback, useEffect, useRef, useState } from 'react';
import { Button, Checkbox, FieldRow } from '@w3d/ui';
import { dedupeDeviceNodeKeys } from '@w3d/components/catalog';
import type { Object3D } from 'three';
import type { Config, W3DComponent, W3DProject, W3DSession } from '../../core/index.js';
import { bindingComponent } from '../../core/references.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ComponentReference } from '../references/Select.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';
import { deviceTree, flattenDeviceNodes, selectedDeviceNodes, visibleDeviceNodes } from './data.js';

interface ModelInstance extends RuntimeEvents { model?: Object3D | null; componentScene?: Object3D; isLoading?: boolean }
interface DeviceInstance extends RuntimeEvents { currentState: string; start(): void; reset(): void }
const modelEvents = ['loadStart', 'loadComplete', 'loadError', 'configUpdated'] as const, deviceEvents = ['exploded', 'reset'] as const;
const readModel = (instance: ModelInstance | null) => ({ nodes: deviceTree(instance?.model?.children || instance?.componentScene?.children || []), loading: instance?.isLoading === true });
const readDevice = (instance: DeviceInstance | null) => ({ state: instance?.currentState || 'normal' });
export function DeviceEditor({ component, project, session, runtime }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null }) {
    const loader = bindingComponent(project.components, component.config.selectedLoaderId, 'ModelLoader'), [refresh, setRefresh] = useState(0), [error, setError] = useState(''), [busy, setBusy] = useState(false), mounted = useRef(false), ticket = useRef(0);
    const read = useCallback((instance: ModelInstance | null) => { void refresh; return readModel(instance); }, [refresh]);
    const model = useRuntimeState<ModelInstance, ReturnType<typeof readModel>>(runtime, loader?.name || '', modelEvents, read), device = useRuntimeState<DeviceInstance, ReturnType<typeof readDevice>>(runtime, component.name, deviceEvents, readDevice);
    const nodes = model.data.nodes, all = flattenDeviceNodes(nodes), [expansion, setExpansion] = useState<{ source: string; keys: Set<string> } | null>(null), source = component.id + ':' + (loader?.id || '') + ':' + JSON.stringify(nodes);
    const expanded = expansion?.source === source ? expansion.keys : new Set(all.map(node => node.key)), mode = component.config.selectionMode || 'level', keys = Array.isArray(component.config.selectedNodeKeys) ? component.config.selectedNodeKeys as string[] : [], selected = new Set(keys), resolved = selectedDeviceNodes(nodes, mode, keys, component.config.explodeLevel);
    useEffect(() => { mounted.current = true; setError(''); setBusy(false); return () => { mounted.current = false; ticket.current++; }; }, [component.id, loader?.id, device.instance]);
    const commit = (config: Config) => { try { session.execute({ type: 'update_component', id: component.id, config }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '设备分解配置保存失败'); } };
    const run = async (reset = false) => {
        const turn = ++ticket.current; setBusy(true);
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current || !runtime || !device.instance) throw new Error('设备分解实例尚未就绪');
            if (current.locked && !reset) throw new Error('请先解锁设备分解组件');
            await runtime.update(session.getSnapshot().document);
            if (!mounted.current || turn !== ticket.current) return;
            const latest = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!latest || (latest.locked && !reset)) throw new Error('组件已移除或锁定，请重新选择');
            const instance = runtime.getScene()?.componentManager.get(current.name) as unknown as DeviceInstance | null;
            if (instance !== device.instance) throw new Error('设备分解实例已切换，请重试');
            if (reset) instance.reset(); else instance.start();
            setError('');
        } catch (reason) { if (mounted.current && turn === ticket.current) setError(reason instanceof Error ? reason.message : '设备分解操作失败'); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    const toggleExpanded = (key: string) => { const next = new Set(expanded); if (next.has(key)) next.delete(key); else next.add(key); setExpansion({ source, keys: next }); };
    const toggleSelected = (key: string) => { const next = new Set(selected); if (next.has(key)) next.delete(key); else next.add(key); commit({ selectedNodeKeys: dedupeDeviceNodeKeys([...next]) }); };
    return <section className="w3dr-device-editor" aria-label="设备分解配置">
        <div className="w3dr-device-actions"><Button size="sm" disabled={component.locked || busy || !device.instance || !resolved.length} onClick={() => void run()}>爆炸</Button><Button size="sm" variant="secondary" disabled={busy || !device.instance} onClick={() => void run(true)}>重置</Button><Button size="sm" variant="secondary" disabled={!loader} onClick={() => setRefresh(value => value + 1)}>刷新结构</Button></div>
        <p role="status" className="w3dr-property-message">{device.data.state === 'exploded' ? '设备已分解' : '设备原位'} · {loader ? mode === 'custom' ? '已选 ' + resolved.length + ' 个节点' : mode === 'leaf' ? '叶子节点 ' + resolved.length + ' 个' : '层级 ' + (component.config.explodeLevel || 1) + '，共 ' + resolved.length + ' 个' : '未绑定模型'}</p>
        {error && <p role="alert" className="w3dr-error">{error}</p>}
        <FieldRow label="关联模型"><ComponentReference label="设备分解关联模型" type="ModelLoader" value={component.config.selectedLoaderId} components={project.components} disabled={component.locked} onChange={value => commit({ selectedLoaderId: value, selectedNodeKeys: [] })} /></FieldRow>
        {!project.components.some(item => item.type === 'ModelLoader') && <p className="w3dr-property-message">场景中没有模型加载器，请先添加模型。</p>}
        {!loader ? <p className="w3dr-property-message">请先绑定模型，再选择参与爆炸的节点。</p> : mode !== 'custom' ? <p className="w3dr-property-message">{mode === 'leaf' ? '当前按叶子节点自动选择，无需手动勾选。' : '当前按爆炸层级自动选择节点。'}在基础属性中调整选择模式及动画参数。</p> : <>
            <div className="w3dr-device-actions"><Button size="sm" variant="secondary" onClick={() => setExpansion({ source, keys: new Set(all.map(node => node.key)) })}>展开全部</Button><Button size="sm" variant="secondary" onClick={() => setExpansion({ source, keys: new Set(nodes.map(node => node.key)) })}>折叠全部</Button><Button size="sm" variant="secondary" disabled={component.locked || !keys.length} onClick={() => commit({ selectedNodeKeys: [] })}>清空选择</Button></div>
            {!nodes.length ? <p className="w3dr-property-message">{model.data.loading ? '正在加载模型结构…' : '当前模型没有可选树节点，可在加载完成后刷新结构。'}</p> : <ul className="w3dr-device-tree" aria-label="设备节点选择">{visibleDeviceNodes(nodes, expanded).map(node => <li key={node.key} className="w3dr-device-node" style={{ paddingInlineStart: Math.min(node.depth - 1, 8) * 12 }}>
                {node.children.length ? <Button size="sm" variant="ghost" aria-label={(expanded.has(node.key) ? '折叠 ' : '展开 ') + node.label} aria-expanded={expanded.has(node.key)} onClick={() => toggleExpanded(node.key)}>{expanded.has(node.key) ? '▾' : '▸'}</Button> : <span className="w3dr-device-spacer" />}
                <Checkbox aria-label={'选择节点 ' + node.label + ' (' + node.key + ')'} checked={selected.has(node.key)} disabled={component.locked} onCheckedChange={() => toggleSelected(node.key)} /><span className="w3dr-device-label" title={node.label}>{node.label}</span><small>{node.objectType}</small>
            </li>)}</ul>}
        </>}
        {resolved.length > 0 && <div className="w3dr-device-summary"><strong>预估节点 · {resolved.length} 个</strong><ul>{resolved.slice(0, 12).map(node => <li key={node.key}><span>{node.label}</span><small>深度 {node.depth}</small></li>)}</ul>{resolved.length > 12 && <p className="w3dr-property-message">仅展示前 12 个节点。</p>}</div>}
    </section>;
}
