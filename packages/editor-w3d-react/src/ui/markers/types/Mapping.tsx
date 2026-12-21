import { useEffect, useRef, useState } from 'react';
import { Button, Select } from '@w3d/ui';
import type { PointTypeMarkerManager } from '@w3d/components/PointTypeMarkerManager';
import { asRecord, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { CameraText } from '../../camera/Fields.js';
import { markerTarget } from './data.js';
import { initializeMarkerBinding, markerMapping, markerMappingTemplate } from './settings.js';

export function MarkerMapping({ component, session, runtime, run, template, setTemplate }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; run(action: () => void): void; template: string; setTemplate(value: string): void }) {
    const mapping = markerMapping(component.config);
    const [message, setMessage] = useState('');
    const input = useRef<HTMLInputElement>(null), mounted = useRef(false), generation = useRef(0);
    useEffect(() => { mounted.current = true; return () => { mounted.current = false; generation.current++; }; }, []);
    useEffect(() => { generation.current++; }, [runtime]);
    const importFile = async (file: File) => {
        const expected = component.config.dataSnapshot;
        try {
            const value: unknown = JSON.parse(await file.text());
            if (!mounted.current) return;
            const current = markerTarget(session, component.id);
            if (current.config.dataSnapshot !== expected) throw new Error('点位快照已变化，请重新导入');
            session.execute({ type: 'update_marker_snapshot', id: component.id, snapshot: value }); setMessage('快照已导入');
        } catch (reason) { if (mounted.current) setMessage(reason instanceof Error ? reason.message : '快照导入失败'); }
    };
    const exportFile = () => {
        const value = session.getSnapshot().document.components.find(item => item.id === component.id)?.config.dataSnapshot ?? {};
        const url = URL.createObjectURL(new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a'); link.href = url; link.download = `点位快照-${Date.now()}.json`; link.click(); URL.revokeObjectURL(url);
    };
    const reapply = async () => {
        const turn = ++generation.current;
        try {
            const current = markerTarget(session, component.id);
            if (current.config.dataSnapshot === null || current.config.dataSnapshot === undefined) throw new Error('暂无快照数据');
            if (!runtime) throw new Error('场景尚未就绪');
            await runtime.refreshMarkerSnapshot(component.id);
            if (!mounted.current || generation.current !== turn) return;
            const latest = markerTarget(session, component.id), instance = runtime.getScene()?.componentManager.get(latest.name) as unknown as PointTypeMarkerManager | null;
            if (!instance) throw new Error('点位实例尚未就绪');
            if (mounted.current && generation.current === turn) setMessage(`已重新执行映射，运行类型 ${instance.config.types.length} 个，点位 ${instance.config.points.length} 个`);
        } catch (reason) { if (mounted.current && generation.current === turn) setMessage(reason instanceof Error ? reason.message : '快照映射失败'); }
    };
    return <details className="w3dr-marker-mapping"><summary>数据映射与快照</summary><div className="w3dr-device-actions"><Select label="数据映射模板" value={template} disabled={component.locked} options={[{ value: 'separate', label: '类型与点位分离' }, { value: 'list', label: '点位列表' }, { value: 'grouped', label: '类型内嵌点位' }]} onValueChange={setTemplate} /><Button disabled={component.locked} onClick={() => run(() => { const current = markerTarget(session, component.id); session.execute({ type: 'update_component', id: component.id, config: { dataMapping: markerMappingTemplate(current.config, template) } }); })}>应用映射模板</Button><Button disabled={component.locked} onClick={() => run(() => session.execute({ type: 'update_component', id: component.id, config: { dataMapping: { enabled: true, template } } }))}>启用映射</Button><Button disabled={component.locked} onClick={() => run(() => initializeMarkerBinding(session, component.id))}>初始化快照绑定</Button><Button disabled={component.locked} onClick={() => input.current?.click()}>导入快照 JSON</Button><Button onClick={exportFile}>导出快照 JSON</Button><Button disabled={component.locked} onClick={() => void reapply()}>重新执行映射</Button></div>
        <input type="file" hidden accept=".json,application/json" ref={input} aria-label="点位快照文件" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; if (file) void importFile(file); }} />
        {([['types', '类型数组路径'], ['points', '点位数组路径'], ['list', '列表路径']] as const).map(([key, label]) => <CameraText key={key} label={label} value={asRecord(mapping.paths)[key]} disabled={component.locked} onChange={value => run(() => session.execute({ type: 'update_component', id: component.id, config: { dataMapping: { paths: { [key]: value } } } }))} />)}
        {message && <p role="status">{message}</p>}
    </details>;
}
