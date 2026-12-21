import { useState } from 'react';
import { Button, FieldRow } from '@w3d/ui';
import type { W3DComponent, W3DProject, W3DSession } from '../../core/index.js';
import { prepareFloorRows } from '../../core/floors.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ComponentReference } from '../references/Select.js';
import { useFloorRuntime } from './runtime.js';
import { FloorSettings } from './Settings.js';

export function FloorEditor({ component, project, session, runtime }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null }) {
    const state = useFloorRuntime(component, project, session, runtime), [editing, setEditing] = useState(false), floors = prepareFloorRows(component.config), exploded = state.status.state === 'exploded';
    return <section className="w3dr-floor-editor" aria-label="楼层爆炸配置"><div className="w3dr-floor-actions"><Button size="sm" disabled={state.busy || !state.ready || (!exploded && (component.locked || !state.status.indices.length))} onClick={() => void state.run(exploded ? 'reset' : 'start')}>{exploded ? '重置' : '爆炸'}</Button><Button size="sm" disabled={state.busy || state.status.selected === null} onClick={() => void state.run('deselect')}>取消选中</Button></div>
        <p role="status" className="w3dr-property-message">{exploded ? '楼层已展开' : '楼层原位'} · 已配置 {floors.length} 层，已加载 {state.status.indices.length} 层{state.status.selected === null ? '' : ' · 选中 ' + state.status.selected + ' 层'}</p>
        {state.error && <p role="alert" className="w3dr-error">{state.error}</p>}
        <FieldRow label="关联模型"><ComponentReference label="楼层爆炸关联模型" type="ModelLoader" value={component.config.selectedLoaderId} components={project.components} disabled={component.locked} onChange={value => { try { session.execute({ type: 'update_component', id: component.id, config: { selectedLoaderId: value || null } }); state.setError(''); } catch (reason) { state.setError(reason instanceof Error ? reason.message : '关联模型保存失败'); } }} /></FieldRow>
        {!project.components.some(item => item.type === 'ModelLoader') && <p className="w3dr-property-message">场景中没有模型加载器，请先添加模型。</p>}
        <p className="w3dr-property-message">{state.loader ? '在楼层设置中编组 Mesh / Group、调整顺序和动画。' : '请选择关联模型，再编辑楼层与对象；既有楼层配置保留。'}</p><Button size="sm" disabled={!state.loader} onClick={() => setEditing(true)}>配置楼层与对象</Button>
        {editing && <FloorSettings component={component} session={session} state={state} onClose={() => setEditing(false)} />}
    </section>;
}
