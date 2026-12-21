import { useCallback, useState, useSyncExternalStore } from 'react';
import { Checkbox, FieldRow, Input } from '@w3d/ui';
import { fieldPatch, readPath, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { governanceNumber, modelGovernance } from '../../../runtime/governance/config.js';
import { modelGovernanceStatus } from './status.js';
import { PropertyNumber } from '../../properties/Number.js';
import type { ModelGovernanceState } from '../../../runtime/governance/models.js';

const empty: Record<string, ModelGovernanceState> = {}, idle = () => () => {};
const numberFields = [['distanceCulling.maxVisibleDistance', '最大可见距离（m）'], ['lod.midDistance', 'LOD 中距离（m）'], ['lod.farDistance', 'LOD 远距离（m）'], ['lod.mediumMeshRatio', '中距离隐藏比例'], ['lod.lowMeshRatio', '远距离隐藏比例'], ['thresholds.trianglesWarning', '单模型三角面预警'], ['thresholds.meshesWarning', '单模型 Mesh 预警']] as const;
export function ModelGovernance({ component, session, runtime }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null }) {
    const manager = runtime?.getGovernance(), subscribe = useCallback((listener: () => void) => manager?.subscribe(listener) || idle(), [manager]), snapshot = useSyncExternalStore(subscribe, manager?.getSnapshot || (() => empty)), state = snapshot[component.id], config = modelGovernance(component.config.largeScene), [error, setError] = useState('');
    const commit = (path: string, value: unknown) => { try { session.execute({ type: 'update_component', id: component.id, config: { largeScene: fieldPatch(path, value) } }); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '治理配置保存失败'); } };
    return <section className="w3dr-model-governance" aria-label="模型大场景治理"><p className="w3dr-property-message">大场景治理 · {config.enabled ? '已启用' : '未启用'}</p><dl className="w3dr-camera-video-info"><div><dt>模型规模</dt><dd>{state?.vertices === null || state?.vertices === undefined ? '未获取' : state.vertices.toLocaleString('zh-CN') + ' Vert · ' + state.triangles?.toLocaleString('zh-CN') + ' Tri'}</dd></div><div><dt>边界尺寸</dt><dd>{state?.bounds ? state.bounds.toFixed(1) + ' m' : '未获取'}</dd></div><div><dt>当前距离</dt><dd>{state?.distanceText || '-'}</dd></div><div><dt>运行状态</dt><dd>{modelGovernanceStatus(state)}</dd></div><div><dt>LOD 级别</dt><dd>{config.lod.enabled ? { high: '高精度', medium: '中精度', low: '低精度' }[state?.level || 'high'] : '未启用'}</dd></div><div><dt>加载状态</dt><dd>{state ? { loaded: '已加载', loading: '加载中', unloaded: '已释放', unloading: '释放中', waiting: '等待模型', error: '加载失败' }[state.loadState] : '等待模型'}</dd></div></dl>
        {error && <p role="alert" className="w3dr-error">{error}</p>}{[['enabled', '启用治理'], ['distanceCulling.enabled', '距离裁剪'], ['lod.enabled', '启用 LOD'], ['lod.preserveInteractiveMeshes', '保留交互 Mesh'], ['streaming.enabled', '参与分块流式']] .map(([path, label]) => <FieldRow label={label} key={path}><Checkbox aria-label={label} checked={readPath(config, path) === true} disabled={component.locked} onCheckedChange={value => commit(path, value === true)} /></FieldRow>)}
        {(['zone', 'floor', 'chunk'] as const).map((key, index) => <FieldRow label={['区域标签', '楼层标签', '分块标签'][index]} key={key}><Input aria-label={['区域标签', '楼层标签', '分块标签'][index]} value={config.organization[key]} disabled={component.locked} onChange={event => commit('organization.' + key, event.target.value.trim())} /></FieldRow>)}
        {numberFields.map(([path, label]) => <FieldRow label={label} key={path}><PropertyNumber label={label} value={Number(readPath(config, path)) || (path.includes('triangles') ? 250000 : path.includes('meshes') ? 300 : 0)} disabled={component.locked} onCommit={value => { const next = governanceNumber(path, value); if (next !== undefined) commit(path, next); }} /></FieldRow>)}
        {state?.riskFlags.map(flag => <p className="w3dr-property-message" key={flag}>{flag}</p>)}{config.streaming.enabled && !config.organization.chunk && <p role="status" className="w3dr-property-message">填写分块标签后，模型将按全局流式距离调度；选中或被组件引用时保持加载。</p>}
    </section>;
}
