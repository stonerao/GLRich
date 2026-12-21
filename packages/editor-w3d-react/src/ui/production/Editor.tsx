import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, FieldRow } from '@w3d/ui';
import { asRecord, type Config, type W3DComponent, type W3DProject, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ComponentReference } from '../references/Select.js';
import { PropertyNumber } from '../properties/Number.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';
import { branchLabels, displayLabels, prepareProductionDraft, productionConfig, records } from './data.js';
import { ProductionSettings } from './Settings.js';

interface ProductionInstance extends RuntimeEvents { getStatus(): Config; getCatalog(): Config | null; enter(): Promise<unknown>; play(): Promise<unknown>; pause(): Promise<unknown>; exit(): Promise<unknown>; seek(seconds: number): Promise<unknown>; selectStage(index: number): Promise<unknown>; setMode(mode: string): unknown; exitFollow(): unknown }
const events = ['stateChanged', 'ready', 'error'] as const, read = (instance: ProductionInstance | null) => ({ status: instance?.getStatus() || {}, catalog: instance?.getCatalog() || {} });
export function ProductionEditor({ component, project, session, runtime }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null }) {
    const { instance, data } = useRuntimeState<ProductionInstance, { status: Config; catalog: Config }>(runtime, component.name, events, read), [error, setError] = useState(''), [editing, setEditing] = useState(false), [busy, setBusy] = useState(false), mounted = useRef(false), ticket = useRef(0), config = productionConfig(component.config), status = data.status;
    useEffect(() => { mounted.current = true; setBusy(false); setError(''); return () => { mounted.current = false; ticket.current++; }; }, [instance]);
    const run = async (action: (target: ProductionInstance) => unknown, cleanup = false) => {
        const turn = ++ticket.current; setBusy(true); setError('');
        try { const target = session.getSnapshot().document.components.find(item => item.id === component.id); if (!target || !instance || runtime?.getScene()?.componentManager.get(target.name) !== instance as unknown) throw new Error('生产组件尚未就绪'); if (target.locked && !cleanup) throw new Error('请先解锁生产组件'); await action(instance); }
        catch (reason) { if (mounted.current && turn === ticket.current) setError(reason instanceof Error ? reason.message : '生产演示操作失败'); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    const commit = (patch: Config) => { try { session.execute({ type: 'update_component', id: component.id, config: patch }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '生产配置保存失败'); } };
    const open = () => { try { prepareProductionDraft(session.getSnapshot().document, component.config); setError(''); setEditing(true); } catch (reason) { setError(reason instanceof Error ? reason.message : '生产配置尚未就绪'); } };
    return <section className="w3dr-production-editor" aria-label="生产工艺演示配置"><FieldRow label="厂区模型"><ComponentReference label="工艺厂区模型" type="ModelLoader" value={config.factoryModelRef} components={project.components} disabled={component.locked} onChange={value => commit({ factoryModelRef: value })} /></FieldRow><FieldRow label="发运车辆模型"><ComponentReference label="工艺发运车辆模型" type="ModelLoader" value={config.vehicleModelRef} components={project.components} disabled={component.locked} onChange={value => commit({ vehicleModelRef: value })} /></FieldRow>
        <p className="w3dr-production-status" role="status">{String(status.waitingReason || (status.active ? '演示已激活' : '准备进入演示'))}</p>{Boolean(error || status.error) && <p role="alert" className="w3dr-error">{error || String(status.error)}</p>}
        <div className="w3dr-production-actions"><Button size="sm" disabled={component.locked || busy || !instance} onClick={() => void run(target => target.enter())}>进入</Button><Button size="sm" disabled={component.locked || busy || !instance} onClick={() => void run(target => target.play())}>播放</Button><Button size="sm" disabled={!status.active} onClick={() => void run(target => target.pause(), true)}>暂停</Button><Button size="sm" disabled={!instance || (!status.active && !busy)} onClick={() => void run(target => target.exit(), true)}>退出</Button></div>
        <FieldRow label={'生产进度 ' + Number(status.time || 0).toFixed(1) + ' / ' + Number(status.duration || 120) + ' 秒'}><PropertyNumber label="生产进度" value={Number(status.time || 0)} min={0} max={Number(status.duration || 120)} step={0.1} slider disabled={component.locked || !status.ready || busy} onCommit={seconds => { void run(target => target.seek(seconds)); }} /></FieldRow>
        <div className="w3dr-production-actions"><Button size="sm" disabled={component.locked || busy || !instance} onClick={() => void run(target => target.setMode('overview'))}>运输总览</Button><Button size="sm" disabled={component.locked || busy || !instance} onClick={() => void run(target => target.setMode('story'))}>工序讲解</Button><Button size="sm" disabled={!instance} onClick={() => void run(target => target.exitFollow(), true)}>退出跟随</Button></div>
        <div className="w3dr-production-chapters" role="group" aria-label="生产章节">{records(data.catalog.stages).map((stage, index) => <Button key={String(stage.id)} size="sm" aria-pressed={status.index === index} disabled={component.locked || busy} onClick={() => void run(target => target.selectStage(index))}>{index + 1} · {String(stage.title)}</Button>)}</div>
        <div className="w3dr-production-toggles">{([[branchLabels, 'branches'], [displayLabels, 'display']] as const).flatMap(([labels, key]) => Object.entries(labels).map(([name, label]) => <FieldRow label={label} key={key + name}><Checkbox aria-label={label} checked={asRecord(config[key])[name] === true} disabled={component.locked} onCheckedChange={value => commit({ [key]: { [name]: value === true } })} /></FieldRow>))}</div>
        <Button size="sm" disabled={component.locked} onClick={open}>编辑工艺、章节与发运</Button>{editing && <ProductionSettings component={component} project={project} session={session} onClose={() => setEditing(false)} />}
    </section>;
}
