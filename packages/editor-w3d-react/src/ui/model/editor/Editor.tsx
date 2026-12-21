import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, FieldRow, NumericField, Select } from '@w3d/ui';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { CameraToggle } from '../../camera/Fields.js';
import { useRuntimeState } from '../../runtime/State.js';
import { BakedMeshPicking } from '../baked/Picking.js';
import { modelBoundsSummary, modelMeshPatch, modelPerformanceSummary, normalizeModelProgress } from './data.js';
import { MeshMaterial } from './Material.js';
import { MeshTransform } from './Transform.js';
import { ModelAnimations } from './Animation.js';

const events = ['loadStart', 'loadProgress', 'loadComplete', 'loadError', 'configUpdated', 'meshMaterialUpdated', 'meshTransformUpdated', 'meshVisibilityChanged', 'animationStarted', 'animationPaused', 'animationResumed', 'animationStopped', 'animationFinished'] as const;
export function ModelEditor({ component, session, runtime, openBaked }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; openBaked?(): void }) {
    const canvasSelection = useSyncExternalStore(session.subscribe, session.getSnapshot).canvasSubSelection;
    const [selected, setSelected] = useState(''), [error, setError] = useState(''), [picking, setPicking] = useState(false), [revision, refresh] = useState(0);
    const highlight = useRef<{ instance: ModelLoader; name: string; mesh: unknown; material: Config } | null>(null);
    const clearHighlight = () => { const owned = highlight.current; highlight.current = null; if (owned && owned.instance.getMeshByName(owned.name) === owned.mesh) { owned.instance.unhighlightMesh(owned.name); owned.instance.updateMeshMaterial(owned.name, owned.material); } };
    const read = useCallback((instance: ModelLoader | null) => ({ loading: instance?.isLoading === true, progress: normalizeModelProgress(instance?.loadProgress), meshes: (instance?.getAllMeshes() || []).map(mesh => ({ name: mesh.name || '未命名', uuid: mesh.uuid })), bounds: instance?.getBounds(), performance: asRecord(instance?.getPerformanceOptimizationSummary()), transform: selected ? instance?.getMeshTransform(selected) : null, material: selected ? highlight.current?.instance === instance && highlight.current.name === selected ? highlight.current.material : instance?.getMeshMaterialProps(selected) : null, animations: instance?.getAnimationNames() || [], active: instance?.currentAction?.isScheduled() ? instance.animations.indexOf(instance.currentAction.getClip()) : -1, playing: instance?.isPlaying() === true, speed: Number(instance?.animationSpeed ?? 1) }), [selected, revision]);
    const model = useRuntimeState(runtime, component.name, events, read), bounds = modelBoundsSummary(model.data.bounds), performance = modelPerformanceSummary(model.data.performance, model.data.meshes.length), config = component.config, baked = asRecord(config.bakedLighting);
    useEffect(() => { setSelected(''); setPicking(false); setError(''); }, [component.id, model.instance]);
    useEffect(() => { if (component.locked) setPicking(false); }, [component.locked]);
    useEffect(() => { if (selected && !model.data.meshes.some(mesh => mesh.name === selected)) setSelected(''); }, [model.data.meshes, selected]);
    useEffect(() => { if (canvasSelection?.componentId === component.id && canvasSelection.targetType === 'mesh' && model.data.meshes.some(mesh => mesh.name === canvasSelection.targetId)) setSelected(canvasSelection.targetId); }, [canvasSelection, component.id, model.data.meshes]);
    useEffect(() => () => clearHighlight(), [selected, model.instance]);
    useEffect(() => { let document = session.getSnapshot().document; return session.subscribe(() => { const next = session.getSnapshot().document; if (next !== document) { document = next; clearHighlight(); } }); }, [session]);
    const run = (work: () => void) => { try { work(); setError(''); refresh(value => value + 1); } catch (reason) { setError(reason instanceof Error ? reason.message : '模型操作失败'); } };
    const selectMesh = (name: string) => { setSelected(name); session.setCanvasSubSelection(name ? { componentId: component.id, targetType: 'mesh', targetId: name } : null); };
    const commit = (patch: Config) => run(() => session.execute({ type: 'update_component', id: component.id, config: patch }));
    const meshUpdate = (transform: Config, material: Config) => run(() => {
        const current = session.getSnapshot().document.components.find(item => item.id === component.id);
        if (!current || !model.instance?.getMeshTransform(selected)) throw new Error('目标 Mesh 已移除或模型尚未就绪');
        clearHighlight();
        // SDK 会按不透明度强制开启透明；其它字段编辑不能把这个运行值反写成作者意图。
        const materialSnapshot = { ...asRecord(model.instance.getMeshMaterialProps(selected)), ...asRecord(asRecord(current.config.material)['mat_' + selected]), ...material };
        session.execute({ type: 'update_component', id: component.id, config: modelMeshPatch(current.config, selected, mergeConfig(asRecord(model.instance.getMeshTransform(selected)), transform), materialSnapshot) });
    });
    const transformUpdate = (key: string, axis: string, value: number) => meshUpdate({ [key]: { [axis]: value } }, {});
    const preview = (action: 'highlight' | 'unhighlight' | 'isolate' | 'all') => run(() => {
        const instance = model.instance;
        if (!instance) return;
        if (action === 'all') instance.showAllMeshes();
        else if (action === 'highlight') { clearHighlight(); highlight.current = { instance, name: selected, mesh: instance.getMeshByName(selected), material: asRecord(instance.getMeshMaterialProps(selected)) }; instance.highlightMesh(selected); }
        else if (action === 'unhighlight') { if (highlight.current) clearHighlight(); else instance.unhighlightMesh(selected); }
        else instance.isolateMesh(selected);
    });
    return <section className="w3dr-model-edit" aria-label="模型编辑">
        {model.data.loading ? <div role="status">加载模型中… {model.data.progress > 0 ? Math.round(model.data.progress * 100) + '%' : ''}{model.data.progress > 0 && <progress aria-label="模型加载进度" max={1} value={model.data.progress} />}</div> : !model.instance ? <p>请先设置模型 URL</p> : <>
            <section className="w3dr-model-edit-section" aria-label="模型尺寸适配"><strong>尺寸适配</strong><FieldRow label="缩放模式"><Select label="模型缩放模式" disabled={component.locked} value={config.sizeMode === 'fit' ? 'fit' : 'scale'} options={[{ value: 'scale', label: '普通缩放' }, { value: 'fit', label: '按最长边适配' }]} onValueChange={sizeMode => commit({ sizeMode })} /></FieldRow>{config.sizeMode === 'fit' && <FieldRow label="目标最长边"><NumericField aria-label="模型目标最长边" value={Number(config.targetSize) > 0 && Number.isFinite(Number(config.targetSize)) ? Number(config.targetSize) : 1} min={0.01} step={0.1} disabled={component.locked} onValueCommit={targetSize => { if (targetSize !== null) commit({ targetSize }); }} /></FieldRow>}<dl className="w3dr-model-summary"><div><dt>当前尺寸</dt><dd>{bounds.size}</dd></div><div><dt>当前最长边</dt><dd>{bounds.max}</dd></div></dl><p className="w3dr-property-message">适配模式按模型包围盒最长边自动缩放，最终缩放 = 自动适配结果 × 通用 Transform 中的 scale。</p></section>
            <section className="w3dr-model-edit-section" aria-label="模型性能优化">
                <strong>性能优化模式 · {config.performanceMode === true ? '已启用' : '未启用'}</strong>
                <CameraToggle label="模型启用性能优化" value={config.performanceMode} disabled={component.locked} onChange={performanceMode => commit({ performanceMode })} />
                <dl className="w3dr-model-summary"><div><dt>网格统计</dt><dd>{performance.meshes}</dd></div><div><dt>批处理结果</dt><dd>{performance.result}</dd></div></dl>
                {config.performanceMode === true && <>
                    <FieldRow label="分区边长"><NumericField aria-label="静态模型合批分区边长" value={Number(config.performanceBatchCellSize) || 0} min={0} step={1} disabled={component.locked} onValueCommit={value => { if (value !== null) commit({ performanceBatchCellSize: value }); }} /></FieldRow>
                    <p className="w3dr-property-message">0 表示整体合并。大场景可按场景单位设置分区边长，让视口跳过画面外的分区。分区越小，绘制调用可能越多。修改后将重新加载模型。</p>
                    <p className="w3dr-property-message">静态网格保留材质贴图，拾取与烘焙通过源 Mesh 代理映射。</p>
                    {performance.hint && <p className="w3dr-property-message">{performance.hint}</p>}
                </>}
            </section>
            <section className="w3dr-model-edit-section" aria-label="模型 Mesh 选择"><FieldRow label={'Mesh（共 ' + model.data.meshes.length + ' 个）'}><Select label="编辑模型 Mesh" value={selected} options={[{ value: '', label: '-- 请选择 --' }, ...model.data.meshes.map(mesh => ({ value: mesh.name, label: mesh.name }))]} onValueChange={selectMesh} /></FieldRow><Button size="sm" disabled={component.locked || !runtime} onClick={() => setPicking(true)}>吸管拾取 Mesh</Button></section>
            {selected && model.data.transform ? <><CameraToggle label="Mesh 可见" value={model.data.transform.visible} disabled={component.locked} onChange={visible => meshUpdate({ visible }, {})} /><div className="w3dr-device-actions"><Button size="sm" onClick={() => preview('highlight')}>高亮 Mesh</Button><Button size="sm" onClick={() => preview('unhighlight')}>取消高亮 Mesh</Button><Button size="sm" onClick={() => preview('isolate')}>隔离 Mesh</Button><Button size="sm" onClick={() => preview('all')}>显示全部 Mesh</Button></div><MeshMaterial value={asRecord(model.data.material)} disabled={component.locked} update={(key, value) => meshUpdate({}, { [key]: value })} /><MeshTransform value={asRecord(model.data.transform)} disabled={component.locked} update={transformUpdate} /></> : <p className="w3dr-property-message">选择一个 Mesh 开始编辑</p>}
            <ModelAnimations names={model.data.animations} active={model.data.active} playing={model.data.playing} speed={model.data.speed} run={(action, index) => run(() => { const instance = model.instance; if (action === 'play') instance?.playAnimation(index ?? 0); else if (action === 'pause') instance?.pauseAnimation(); else if (action === 'resume') instance?.resumeAnimation(); else instance?.stopAnimation(); })} setSpeed={speed => run(() => model.instance?.setAnimationSpeed(speed))} />
            <section className="w3dr-model-edit-section" aria-label="模型烘焙摘要"><strong>烘焙光照 · {baked.enabled ? '已启用' : '已禁用'}</strong><dl className="w3dr-model-summary"><div><dt>已配置贴图</dt><dd>{Object.keys(asRecord(baked.textureMapping)).length} 个</dd></div>{Boolean(baked.enabled) && <div><dt>强度</dt><dd>{String(baked.intensity ?? 3.5)}</dd></div>}</dl><Button size="sm" disabled={!openBaked} onClick={openBaked}>管理烘焙贴图</Button></section>
        </>}{error && <p role="alert" className="w3dr-error">{error}</p>}{picking && <BakedMeshPicking componentId={component.id} runtime={runtime} cancelLabel="取消 Mesh 吸管" onError={setError} onClose={() => setPicking(false)} onPick={name => { setSelected(name); setPicking(false); }} />}
    </section>;
}
