import { useEffect, useId, useState } from 'react';
import { Button, FieldRow, Select } from '@w3d/ui';
import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../runtime/State.js';

interface PatrolInstance extends RuntimeEvents { getVisibilityState(): Config; setEntityVisible(ref: string, visible: boolean, options: { owner: string }): void; restoreVisibility(owner: string): void }
const events = ['visibilityChange', 'patrolState'] as const;
const read = (instance: PatrolInstance | null) => instance?.getVisibilityState() || {};
export function PatrolVisibility({ component, session, runtime }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const state = useRuntimeState<PatrolInstance, Config>(runtime, component.name, events, read), panel = useId(), owner = 'editor-visibility:' + component.id + ':' + panel, [selected, setSelected] = useState(''), [error, setError] = useState('');
    const entities = Array.isArray(state.data.entities) ? state.data.entities.map(asRecord) : [], index = entities.findIndex(item => String(item.id) === selected), current = index >= 0 ? selected : '';
    useEffect(() => () => { state.instance?.restoreVisibility(owner); }, [state.instance, owner]);
    const apply = (visible?: boolean) => { try { if (!state.instance) throw new Error('巡视实例尚未就绪'); if (visible === undefined) state.instance.restoreVisibility(owner); else { const latest = session.getSnapshot().document.components.find(item => item.id === component.id); if (!latest || latest.locked) throw new Error('请先解锁巡视组件'); state.instance.setEntityVisible(current, visible, { owner }); } setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '巡视显示更新失败'); } };
    return <section><p className="w3dr-property-message">当前巡视使用项目业务配置中的路线、状态与时间。在业务配置中编辑路线；运行时使用巡视控制切换路线、暂停或返回驻站。</p>{error && <p role="alert" className="w3dr-error">{error}</p>}<FieldRow label="临时实体显示"><Select label="巡视实际实体" value={index >= 0 ? String(index) : 'empty'} options={[{ value: 'empty', label: '请选择' }, ...entities.map((item, at) => ({ value: String(at), label: String(item.id) + ' · ' + (item.visible ? '显示' : '隐藏') }))]} onValueChange={value => setSelected(value === 'empty' ? '' : String(entities[Number(value)].id))} /></FieldRow><div className="w3dr-device-actions"><Button size="sm" disabled={component.locked || !current || !state.instance} onClick={() => apply(false)}>隐藏巡视实体</Button><Button size="sm" disabled={component.locked || !current || !state.instance} onClick={() => apply(true)}>显示巡视实体</Button><Button size="sm" disabled={!state.instance} onClick={() => apply()}>恢复本面板覆盖</Button></div><p className="w3dr-property-message">临时显示不写入工程；运行分类和工作台筛选仍生效。离开面板仅释放本面板覆盖。</p></section>;
}
