import { useEffect, useState } from 'react';
import { Button, Checkbox, FieldRow, NumericField } from '@w3d/ui';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DProject, type W3DSession } from '../../core/index.js';
import { PropertyNumber } from '../properties/Number.js';
import { assertEffectFresh, createPipelineDraft, effectiveConfig, effectMeta, effectOrder, gradingFields, pipelinePatch, renderFields, visualPresets, type EffectType, type PipelineDraft, type PostProcessingSdk } from './data.js';
import { EffectEditor, type EffectDraft } from './Effect.js';
import { PipelineOrder } from './Order.js';

export function PostProcessingEditor({ component, project, session, onError }: { component: W3DComponent; project: W3DProject; session: W3DSession; onError(message: string): void }) {
    const [sdk, setSdk] = useState<PostProcessingSdk | null>(null), [loadError, setLoadError] = useState(''), [order, setOrder] = useState<PipelineDraft | null>(null), [effect, setEffect] = useState<EffectDraft | null>(null), [error, setError] = useState('');
    useEffect(() => { let active = true; void import('@w3d/components/PostProcessing').then(module => { if (active) setSdk(() => module.PostProcessing); }).catch(reason => { if (active) setLoadError(reason instanceof Error ? reason.message : '后期模块加载失败'); }); return () => { active = false; }; }, []);
    const current = () => { const found = session.getSnapshot().document.components.find(item => item.id === component.id); if (!found) throw new Error('后期组件已移除'); return found; };
    const commit = (patch: Config): boolean => { try { session.execute({ type: 'update_component', id: component.id, config: patch }); onError(''); return true; } catch (reason) { onError(reason instanceof Error ? reason.message : '修改后期配置失败'); return false; } };
    if (!sdk) return <p role={loadError ? 'alert' : 'status'} className={loadError ? 'w3dr-error' : 'w3dr-property-message'}>{loadError || '正在准备后期面板…'}</p>;
    const resolved = effectiveConfig(sdk, component.config), types = effectOrder(sdk, component.config), disabled = component.locked, enabledCount = types.filter(type => asRecord(resolved[type]).enabled === true).length;
    const openEffect = (type: EffectType, fromOrder = false) => { setError(''); setEffect({ type, baseline: current().config, patch: structuredClone(fromOrder ? order?.params[type] || {} : {}), fromOrder }); };
    const saveEffect = () => {
        if (!effect) return;
        try {
            if (effect.fromOrder && order) {
                const { enabled, ...params } = effect.patch;
                setOrder({ ...order, params: { ...order.params, [effect.type]: params }, enabled: { ...order.enabled, [effect.type]: enabled === undefined ? order.enabled[effect.type] : enabled === true } });
            } else {
                assertEffectFresh(current().config, effect.baseline, effect.type);
                session.execute({ type: 'update_component', id: component.id, config: { [effect.type]: effect.patch } }); onError('');
            }
            setEffect(null); setError('');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存后期参数失败'); }
    };
    const saveOrder = () => {
        if (!order) return;
        try { const patch = pipelinePatch(sdk, current().config, order); session.execute({ type: 'update_component', id: component.id, config: patch }); onError(''); setOrder(null); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '保存后期链路失败'); }
    };
    const effectResolved = effect?.fromOrder && order ? mergeConfig(resolved, { [effect.type]: { enabled: order.enabled[effect.type] } }) : resolved;
    return <section className="w3dr-post-editor" aria-label="后期处理配置">
        <div className="w3dr-post-actions">{visualPresets.map(preset => <Button key={preset.value} size="sm" disabled={disabled} onClick={() => commit(structuredClone(sdk.visualPresets[preset.value]))}>{preset.label}</Button>)}</div>
        <FieldRow label="整体开关"><Checkbox aria-label="启用后期处理" checked={resolved.enabled !== false} disabled={disabled} onCheckedChange={enabled => commit({ enabled: enabled === true })} /></FieldRow><p className="w3dr-property-message">关闭整体开关会保留各效果参数和开关状态。</p>
        <details className="w3dr-post-settings"><summary>渲染、分层与色彩校正</summary><FieldRow label="缓存静态厂区"><Checkbox aria-label="缓存静态厂区" checked={resolved.cacheStaticScene === true} disabled={disabled} onCheckedChange={enabled => commit({ cacheStaticScene: enabled === true })} /></FieldRow>
            {renderFields.map(field => <FieldRow key={field.key} label={field.label} hint={field.key === 'samples' ? '留空使用默认采样' : '留空不分层；0 是有效图层'}><NumericField aria-label={field.label} value={typeof resolved[field.key] === 'number' ? resolved[field.key] as number : null} nullable min={0} max={field.max} step={1} disabled={disabled} onValueCommit={value => commit({ [field.key]: value })} /></FieldRow>)}
            <FieldRow label="色彩校正"><Checkbox aria-label="色彩校正" checked={asRecord(resolved.grading).enabled === true} disabled={disabled} onCheckedChange={enabled => commit({ grading: { enabled: enabled === true } })} /></FieldRow>
            {gradingFields.map(field => <FieldRow key={field.key} label={field.label}><PropertyNumber label={field.label} value={Number(asRecord(resolved.grading)[field.key] ?? field.default)} min={field.min} max={field.max} step={0.01} disabled={disabled} onCommit={value => commit({ grading: { [field.key]: value } })} /></FieldRow>)}
        </details>
        <div className="w3dr-post-list-heading"><strong>后期列表</strong><span>{enabledCount}/{types.length} 已启用</span></div><div className="w3dr-post-actions"><Button size="sm" disabled={disabled} onClick={() => { setError(''); setOrder(createPipelineDraft(sdk, current().config)); }}>调整顺序</Button><Button size="sm" disabled={disabled} onClick={() => commit({ pipeline: effectiveConfig(sdk, {}).pipeline })}>恢复默认顺序</Button></div>
        <ol className="w3dr-post-effects">{types.map((type, index) => <li key={type} className="w3dr-post-effect" data-effect={type}><div className="w3dr-post-effect-info"><strong>{index + 1}. {effectMeta[type].label}</strong><p>{effectMeta[type].description}</p></div><div className="w3dr-post-effect-actions"><Checkbox aria-label={'启用 ' + effectMeta[type].label} checked={asRecord(resolved[type]).enabled === true} disabled={disabled} onCheckedChange={enabled => commit({ [type]: { enabled: enabled === true } })} /><Button size="sm" disabled={disabled} onClick={() => openEffect(type)}>编辑 {effectMeta[type].label}</Button></div></li>)}</ol>
        <p className="w3dr-property-message">RenderPass 固定在最前，OutputPass 固定在最后。AO 类效果可叠加，建议一次启用一个。</p>
        {order && !effect && <PipelineOrder draft={order} disabled={disabled} error={error} onChange={setOrder} onEdit={type => openEffect(type, true)} onClose={() => { setOrder(null); setError(''); }} onSave={saveOrder} />}
        {effect && <EffectEditor draft={effect} resolved={effectResolved} component={component} project={project} disabled={disabled} error={error} onChange={setEffect} onClose={() => { setEffect(null); setError(''); }} onSave={saveEffect} />}
    </section>;
}
