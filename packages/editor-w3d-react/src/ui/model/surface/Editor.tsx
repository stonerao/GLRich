import { useState } from 'react';
import { Button } from '@w3d/ui';
import { asRecord, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { useRuntimeState, type RuntimeEvents } from '../../runtime/State.js';
import { materialStateName } from './data.js';
import { SurfaceSettings, type ModelSurfaceAssets, type SurfaceInstance } from './Settings.js';

interface MaterialInstance extends SurfaceInstance, RuntimeEvents {}
const events = ['surfaceProfileApplied', 'bakedLightingApplied', 'bakedLightingRemoved', 'bakedLightingError', 'loadStart', 'loadError', 'loadComplete', 'configUpdated'] as const;
const read = (instance: MaterialInstance | null) => ({ status: instance?.getMaterialStatus() || {}, loading: instance?.isLoading === true, error: String(instance?.loadError || '') });
export function ModelSurface({ component, session, runtime, assets, openBaked }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: ModelSurfaceAssets; openBaked?(): void }) {
    const [editing, setEditing] = useState(false), model = useRuntimeState<MaterialInstance, ReturnType<typeof read>>(runtime, component.name, events, read), surface = asRecord(model.data.status.surface), baked = asRecord(model.data.status.baked), error = String(surface.error || baked.error || model.data.error), unmatched = Array.isArray(baked.unmatchedTargets) ? baked.unmatchedTargets : [];
    return <section aria-label="模型工业表面策略"><p className="w3dr-property-message">工业表面策略 · {asRecord(component.config.surfaceProfile).enabled === true ? '已启用' : '未启用'}</p>{error ? <p role="alert" className="w3dr-error">{error}</p> : <p role="status" className="w3dr-property-message">表面：{materialStateName(surface.state)} · 烘焙：{materialStateName(baked.state)}{baked.appliedCount ? '（' + String(baked.appliedCount) + ' 个网格）' : ''}{model.data.loading ? ' · 模型加载中' : ''}</p>}{unmatched.length > 0 && <p className="w3dr-property-message">未匹配的烘焙对象：{unmatched.join('、')}</p>}<div className="w3dr-device-actions"><Button size="sm" onClick={() => setEditing(true)}>配置草地、道路与建筑表面</Button><Button size="sm" disabled={!openBaked} onClick={openBaked}>管理烘焙贴图</Button></div>{editing && <SurfaceSettings key={component.id} component={component} session={session} runtime={runtime} assets={assets} onClose={() => setEditing(false)} />}</section>;
}
