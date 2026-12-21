import { useEffect, useRef, useState } from 'react';
import { Button, Dialog, DialogContent, Input } from '@w3d/ui';
import type { AssetRecord } from '@w3d/contracts';
import { asRecord, type Config, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { ResourcePicker, type AssetPickerRequest } from '../../ResourcePicker.js';
import { useRuntimeState, type RuntimeEvents } from '../../runtime/State.js';
import type { ModelSurfaceAssets } from '../surface/Settings.js';
import { structureRows } from '../structure/data.js';
import { applyBakedBatch, previewBakedBatch, type BakedBatchRow, type BakedMatchRules } from './batch.js';
import { bakedConfig, bakedDraft, bakedMeshTree, recommendedBakedChunk, type BakedInstance } from './data.js';
import { BakedFields } from './Fields.js';
import { BakedTree } from './Tree.js';
import { BakedBatchPanel } from './BatchPanel.js';
import { BakedMeshPicking } from './Picking.js';

interface Model extends BakedInstance, RuntimeEvents {}
const events = ['loadStart', 'loadComplete', 'loadError', 'configUpdated', 'bakedLightingApplied', 'bakedLightingRemoved', 'bakedLightingError', 'bakedLightingConfigUpdated'] as const;
const read = (instance: Model | null) => ({ nodes: bakedMeshTree(instance), status: instance?.getMaterialStatus() || {}, loading: instance?.isLoading === true });
export function BakedLightingEditor({ component, session, runtime, assets, open, onClose }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: ModelSurfaceAssets; open: boolean; onClose(): void }) {
    const [draft, setDraft] = useState(() => bakedDraft(component.config.bakedLighting)), [busy, setBusy] = useState(false), [error, setError] = useState(''), [message, setMessage] = useState('');
    const [mode, setMode] = useState('manual'), [query, setQuery] = useState(''), [active, setActive] = useState(''), [expanded, setExpanded] = useState(new Set<string>()), [picking, setPicking] = useState(false);
    const [picker, setPicker] = useState<AssetPickerRequest | null>(null), [batchAssets, setBatchAssets] = useState<AssetRecord[]>([]), [previewRows, setPreviewRows] = useState<BakedBatchRow[]>([]), [filter, setFilter] = useState('all');
    const [rules, setRules] = useState<BakedMatchRules>({ suffix: '_bake,_LM,_lightmap', prefix: '', mode: 'exact', replace: '' });
    const baseline = useRef([component.config.bakedLighting, component.config.url]), initialized = useRef<Model | null>(null), mounted = useRef(false), ticket = useRef(0);
    const model = useRuntimeState<Model, ReturnType<typeof read>>(open ? runtime : null, component.name, events, read);
    const meshCount = structureRows(model.data.nodes, null).filter(row => row.node.isMesh).length, disabled = component.locked || busy, fieldsDisabled = disabled || !draft.enabled;
    const dualAtlas = draft.mode === 'dualAtlas';
    const target = () => {
        const current = session.getSnapshot().document.components.find(item => item.id === component.id);
        if (!current || current.type !== 'ModelLoader') throw new Error('模型组件已移除');
        if (current.locked) throw new Error('请先解锁模型组件');
        return current;
    };
    const reload = () => {
        const current = session.getSnapshot().document.components.find(item => item.id === component.id);
        if (!current) return;
        baseline.current = [current.config.bakedLighting, current.config.url]; setDraft(bakedDraft(current.config.bakedLighting)); setPreviewRows([]); setFilter('all'); setError(''); setMessage('');
    };
    useEffect(() => {
        mounted.current = open; ticket.current++; setBusy(false);
        if (open) { reload(); setMode('manual'); initialized.current = null; }
        else { setQuery(''); setActive(''); setExpanded(new Set()); setPicker(null); setPicking(false); }
        return () => { mounted.current = false; ticket.current++; };
    }, [open, runtime]);
    useEffect(() => {
        if (open && model.instance && model.data.nodes.length && initialized.current !== model.instance) { initialized.current = model.instance; setExpanded(new Set(model.data.nodes.map((_, index) => String(index)))); }
    }, [open, model.instance, model.data.nodes]);
    useEffect(() => { if (component.locked) setPicking(false); }, [component.locked]);
    const update = (patch: Config) => { setDraft(previous => ({ ...previous, ...patch })); setError(''); setMessage(''); };
    const clearTexture = (name: string) => { const mapping = { ...asRecord(draft.textureMapping) }; delete mapping[name]; update({ textureMapping: mapping }); };
    const openTexture = (name: string) => { setActive(name); setPicker({ componentId: component.id, field: name, label: '烘焙纹理', category: 'texture', keyword: name.trim(), currentValue: String(asRecord(draft.textureMapping)[name] || '') }); };
    const save = async (closeAfter: boolean) => {
        const turn = ++ticket.current; let authored = false; setBusy(true); setError(''); setMessage('');
        try {
            target();
            session.execute({ type: 'update_model_baked_lighting', id: component.id, config: bakedConfig(draft), expectedBakedLighting: baseline.current[0], expectedUrl: baseline.current[1] });
            const current = session.getSnapshot().document.components.find(item => item.id === component.id)!;
            authored = true; baseline.current = [current.config.bakedLighting, current.config.url];
            await runtime?.refreshModelBakedLighting(component.id, session.getSnapshot().document);
            if (!mounted.current || turn !== ticket.current) return;
            const latest = session.getSnapshot().document.components.find(item => item.id === component.id), instance = latest && runtime?.getScene()?.componentManager.get(latest.name) as unknown as BakedInstance | null;
            const status = asRecord(instance?.getMaterialStatus().baked);
            if (status.state === 'error') throw new Error(String(status.error || '烘焙应用失败'));
            setMessage(instance ? '烘焙配置已应用' : '烘焙配置已保存，模型就绪后应用');
            if (closeAfter) {
                runtime?.getScene()?.eventSystem.emit('bakedLightingConfigUpdated', { config: current.config.bakedLighting, modelLoaderId: component.id });
                onClose();
            }
        } catch (reason) { if (mounted.current && turn === ticket.current) setError((authored ? '配置已保存，运行应用失败：' : '') + (reason instanceof Error ? reason.message : '烘焙配置保存失败')); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    const clearBatch = () => { setBatchAssets([]); setPreviewRows([]); setFilter('all'); };
    const applyPreview = () => { const result = applyBakedBatch(asRecord(draft.textureMapping), previewRows); update({ textureMapping: result.mapping }); setMode('manual'); setMessage(`已批量写入 ${result.meshes} 个 Mesh 的烘焙草稿${result.groups ? `，其中由 Group 展开 ${result.groups} 项` : ''}`); };
    return <><Dialog open={open && !picker && !picking} onOpenChange={value => { if (!value) onClose(); }}><DialogContent title="烘焙光照配置" description="选择贴图和批量匹配只修改草稿，应用或保存后生效。" className="w3dr-baked-modal">
        <div className="w3dr-baked-body">
            {component.config.performanceMode === true && <p className="w3dr-property-message">性能优化模式已启用，烘焙贴图会通过源 Mesh 代理同步到合并 Mesh。</p>}
            <BakedFields draft={draft} locked={component.locked} busy={busy} update={update} />
            {draft.disableInEditor === true && <p className="w3dr-property-message">当前为编辑态，已按设置跳过烘焙贴图加载；切换到预览态后会正常加载。</p>}
            {!dualAtlas && <>
            {meshCount >= 300 && <p className="w3dr-property-message">当前模型 Mesh 数量较大，建议优先关闭独立材质，并将分批应用数量控制在 {recommendedBakedChunk(meshCount)} 左右。</p>}
            <div className="w3dr-device-actions"><Button aria-pressed={mode === 'manual'} onClick={() => setMode('manual')}>手动配置</Button><Button aria-pressed={mode === 'batch'} onClick={() => setMode('batch')}>批量匹配</Button></div>
            {mode === 'batch' ? <BakedBatchPanel assets={batchAssets} rules={rules} rows={previewRows} filter={filter} independent={draft.IndependentMaterial === true} disabled={fieldsDisabled} locked={disabled} updateRules={patch => setRules(previous => ({ ...previous, ...patch }))} setFilter={setFilter} choose={() => setPicker({ componentId: component.id, field: '', label: '批量烘焙纹理', category: 'texture', multiple: true })} clear={clearBatch} preview={() => { setPreviewRows(previewBakedBatch(batchAssets, model.data.nodes, draft, rules)); setFilter('all'); }} apply={applyPreview} /> : <>
                <div className="w3dr-device-actions"><Input aria-label="搜索烘焙 Mesh" placeholder="搜索 Mesh / Group" value={query} disabled={!draft.enabled} onChange={event => setQuery(event.target.value)} />{query && <Button size="sm" onClick={() => setQuery('')}>清空 Mesh 搜索</Button>}<Button disabled={fieldsDisabled || !runtime || !model.instance} onClick={() => setPicking(true)}>吸管选物</Button><Button disabled={fieldsDisabled || !Object.keys(asRecord(draft.textureMapping)).length} onClick={() => update({ textureMapping: {} })}>清空烘焙贴图</Button></div>
                {model.data.loading ? <p role="status">模型加载中…</p> : <BakedTree nodes={model.data.nodes} mapping={asRecord(draft.textureMapping)} query={query} expanded={expanded} active={active} disabled={fieldsDisabled} resolver={assets?.assetUrlResolver} setExpanded={setExpanded} select={setActive} texture={openTexture} clear={clearTexture} />}
            </>}
            </>}
            {error && <p role="alert" className="w3dr-error">{error}</p>}{message && <p role="status">{message}</p>}
        </div>
        <div className="w3dr-baked-footer"><span>{dualAtlas ? '按模型材质绑定图集' : `已配置 ${Object.keys(asRecord(draft.textureMapping)).length} / ${meshCount}`}</span><div className="w3dr-dialog-actions"><Button disabled={busy} onClick={reload}>重新载入配置</Button><Button onClick={onClose}>取消烘焙配置</Button><Button disabled={fieldsDisabled} onClick={() => void save(false)}>{busy ? '正在应用…' : '应用烘焙配置'}</Button><Button variant="primary" disabled={disabled} onClick={() => void save(true)}>保存烘焙配置</Button></div></div>
    </DialogContent></Dialog>
        {open && picker && <ResourcePicker request={picker} projectId={assets?.projectId || ''} host={assets?.host} assetUrlResolver={assets?.assetUrlResolver} onClose={() => setPicker(null)} onConfirm={asset => { target(); update({ textureMapping: { ...asRecord(draft.textureMapping), [picker.field]: asset.url } }); setPicker(null); }} onConfirmMany={values => { target(); setBatchAssets(values); setPreviewRows([]); setFilter('all'); setPicker(null); }} />}
        {open && picking && <BakedMeshPicking componentId={component.id} runtime={runtime} onClose={() => setPicking(false)} onError={setError} onPick={name => { setActive(name); setQuery(name); setMode('manual'); setPicking(false); setMessage('已拾取 Mesh：' + name); }} />}
    </>;
}
