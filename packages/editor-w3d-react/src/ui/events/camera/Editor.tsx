import { Button, Checkbox, CommitTextField, FieldRow, NumericField, Select, Textarea } from '@w3d/ui';
import { asRecord, type Config, type W3DProject } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import type { PickEventTarget } from '../Method.js';
import { EventTargets } from '../Targets.js';
import { readMethodObject, setMethodParameter } from '../methodValues.js';
import { cameraMesh, cameraMeshPatch, cameraPayload, cameraPoint, cameraPointChoices, cameraPointPatch, defaultCameraPayload, patchCameraPayload } from './data.js';

export function CameraPayloadEditor({ method, parameters, project, runtime, onChange, pickTarget }: { method: string; parameters: unknown; project: W3DProject; runtime: W3DRuntime | null; onChange(parameters: Config[]): void; pickTarget?: PickEventTarget }) {
    const payload = cameraPayload(parameters);
    if (!payload) return <><FieldRow label="相机参数表达式"><Textarea spellCheck={false} aria-label="相机参数表达式" value={readMethodObject(parameters, 'payload').expression} onChange={event => onChange(setMethodParameter(parameters, 'payload', event.target.value))} /></FieldRow><Button onClick={() => onChange(setMethodParameter(parameters, 'payload', defaultCameraPayload(method, project)))}>使用相机参数配置</Button></>;
    const patch = (update: Config) => onChange(patchCameraPayload(parameters, update));
    const point = cameraPoint(payload), position = asRecord(point.position), mesh = cameraMesh(payload);
    const points = cameraPointChoices(project), models = project.components.filter(component => component.type === 'ModelLoader');
    const model = models.find(component => component.id === mesh.componentId);
    const number = (label: string, value: unknown, fallback: number, update: (value: number) => void, step = 0.1) => <FieldRow label={label}><NumericField step={step} aria-label={label} value={Number.isFinite(Number(value)) ? Number(value) : fallback} onValueCommit={value => update(value ?? fallback)} /></FieldRow>;
    const selectMesh = (value: Config) => {
        const names = Array.isArray(value.meshNames) ? value.meshNames : [], paths = Array.isArray(value.nodePaths) ? value.nodePaths : [];
        patch(cameraMeshPatch(payload, { meshName: names[0] || '', nodePath: paths[0] || '', includeChildren: value.includeChildren !== false }));
    };
    return <section className="w3dr-event-fields" aria-label="相机跳转参数">
        {method.toLowerCase() === 'jumptopoint' ? <>
            <FieldRow label="点位来源"><Select label="点位来源" value={String(point.source)} options={[{ value: 'manual', label: '手工坐标' }, { value: 'manager', label: '点位管理器' }]} onValueChange={source => patch(cameraPointPatch(payload, { source, pointId: source === 'manager' ? point.pointId || points[0]?.value || '' : '' }))} /></FieldRow>
            {point.source === 'manager' ? <FieldRow label="管理器点位"><Select label="管理器点位" value={String(point.pointId)} options={point.pointId && !points.some(item => item.value === point.pointId) ? [...points, { value: String(point.pointId), label: String(point.pointId) }] : points} onValueChange={pointId => patch(cameraPointPatch(payload, { source: 'manager', pointId }))} /></FieldRow>
                : (['x', 'y', 'z'] as const).map(axis => <div key={axis}>{number(`目标坐标 ${axis.toUpperCase()}`, position[axis], 0, value => patch(cameraPointPatch(payload, { source: 'manual', pointId: '', position: { ...position, [axis]: value } })))}</div>)}
        </> : <>
            <FieldRow label="目标模型"><Select label="目标模型" value={String(mesh.componentId)} options={models.map(component => ({ value: component.id, label: `${component.name} (${component.id})` }))} onValueChange={componentId => patch(cameraMeshPatch(payload, { componentId, meshName: '', nodePath: '', includeChildren: true }))} /></FieldRow>
            {model && <EventTargets key={model.id} single component={model} runtime={runtime} value={{ mode: 'target', meshNames: mesh.meshName ? [mesh.meshName] : [], nodePaths: mesh.nodePath ? [mesh.nodePath] : [], includeChildren: mesh.includeChildren }} onChange={selectMesh} onPick={pickTarget && (() => pickTarget(model.id, target => patch(cameraMeshPatch(payload, { meshName: target.meshName, nodePath: target.meshName ? '' : target.nodePath, includeChildren: target.meshName ? true : mesh.includeChildren }))))} />}
            <FieldRow label="手工 Mesh 名称"><CommitTextField label="手工 Mesh 名称" value={mesh.meshName} onValueCommit={meshName => patch(cameraMeshPatch(payload, { meshName, nodePath: '', includeChildren: true }))} /></FieldRow>
            <FieldRow label="手工节点路径"><CommitTextField label="手工节点路径" value={mesh.nodePath} onValueCommit={nodePath => patch(cameraMeshPatch(payload, { meshName: '', nodePath }))} /></FieldRow>
        </>}
        {number('相机距离', payload.distance, 8, distance => patch({ distance }))}
        {number('跳转时长 ms', payload.duration, 1200, duration => patch({ duration }), 100)}
        {number('跳转速度', payload.speed, 1, speed => patch({ speed }))}
        <p>速度大于 0 时按移动距离计算时长，设为 0 时使用跳转时长。</p>
        <label><Checkbox aria-label="自动看向目标" checked={payload.autoLookAt !== false} onCheckedChange={value => patch({ autoLookAt: value === true })} /> 自动看向目标</label>
        {(['x', 'y', 'z'] as const).map(axis => <div key={axis}>{number(`观察方向 ${axis.toUpperCase()}`, asRecord(payload.direction)[axis], axis === 'y' ? .35 : 1, value => patch({ direction: { x: 1, y: .35, z: 1, ...asRecord(payload.direction), [axis]: value } }))}</div>)}
    </section>;
}
