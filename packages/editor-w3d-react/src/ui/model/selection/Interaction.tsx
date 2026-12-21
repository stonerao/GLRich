import { useState } from 'react';
import { Button, Select } from '@w3d/ui';
import type { W3DComponent, W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { MeshNamePicker } from './Picker.js';

export function ModelInteraction({ component, session, runtime }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const value = component.config.interactiveMeshes, mode = Array.isArray(value) || value === 'custom' ? 'custom' : value === '*' ? 'all' : value === false || value === null || value === undefined ? 'disabled' : 'legacy';
    const [request, setRequest] = useState<{ value: unknown; url: unknown; selected: unknown[] } | null>(null), [error, setError] = useState('');
    const open = () => { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (!current) return; setRequest({ value: current.config.interactiveMeshes, url: current.config.url, selected: Array.isArray(current.config.interactiveMeshes) ? [...current.config.interactiveMeshes] : [] }); setError(''); };
    return <div className="w3dr-model-interaction"><Select label="模型交互模式" value={mode} disabled={component.locked} options={[{ value: 'disabled', label: '禁用' }, { value: 'all', label: '全部启用' }, { value: 'custom', label: '指定 Mesh' }, ...(mode === 'legacy' ? [{ value: 'legacy', label: '当前原始值：' + String(value), disabled: true }] : [])]} onValueChange={next => {
        if (next === 'custom') { open(); return; }
        try { session.execute({ type: 'update_component', id: component.id, config: { interactiveMeshes: next === 'all' ? '*' : false } }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '交互模式保存失败'); }
    }} />{mode === 'custom' && <><span>已指定 {Array.isArray(value) ? value.length : 0} 个 Mesh</span><Button size="sm" disabled={component.locked} onClick={open}>选择交互 Mesh</Button></>}{error && <p role="alert" className="w3dr-error">{error}</p>}{request && <MeshNamePicker component={component} runtime={runtime} selected={request.selected} groups={false} disabled={component.locked} onClose={() => setRequest(null)} onConfirm={names => { session.execute({ type: 'update_model_interaction', id: component.id, names, expectedInteractiveMeshes: request.value, expectedUrl: request.url }); }} />}</div>;
}
