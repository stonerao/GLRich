import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, ColorField, FieldRow, Input, NumericField, Select } from '@w3d/ui';
import { createComponentMetadata } from '@w3d/components/catalog';
import { mergeConfig, type Config, type W3DComponent, type W3DProject, type W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';
import { ComponentReference } from '../references/Select.js';
import { bindingComponent } from '../../core/references.js';
import { RawJson } from '../properties/Field.js';
import { parseMaterialNames, prepareRules, presetOptions, resolvedWater, waterNumbers, type WaterRule } from './data.js';
import { WaterRules } from './Rules.js';

export function WaterEditor({ component, project, session, runtime }: { component: W3DComponent; project: W3DProject; session: W3DSession; runtime: W3DRuntime | null }) {
    const [error, setError] = useState(''), [ruleError, setRuleError] = useState(''), [message, setMessage] = useState(''), [busy, setBusy] = useState(false), [pickingModel, setPickingModel] = useState(false), [rules, setRules] = useState<{ baseline: unknown; config: Config } | null>(null), mounted = useRef(false), owner = useRef(runtime); owner.current = runtime;
    useEffect(() => { mounted.current = true; setBusy(false); return () => { mounted.current = false; }; }, [runtime]);
    useEffect(() => { setPickingModel(false); }, [component.config.geometryType, component.config.modelRef]);
    const config = resolvedWater(mergeConfig(createComponentMetadata('WaterEffect')?.defaultConfig || {}, component.config)), disabled = component.locked;
    const post = project.components.find(item => item.type === 'PostProcessing' && item.config.enabled !== false), mismatchedLayer = post && post.config.dynamicLayer !== config.layer;
    const commit = (patch: Config): boolean => { try { session.execute({ type: 'update_component', id: component.id, config: patch }); setError(''); setMessage(''); return true; } catch (reason) { setError(reason instanceof Error ? reason.message : '水面配置保存失败'); return false; } };
    const refresh = async () => {
        if (!runtime || busy) return; const active = runtime; setBusy(true); setMessage(''); setError('');
        try {
            await active.update(session.getSnapshot().document); if (!mounted.current || owner.current !== active) return;
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current || current.locked) throw new Error(current ? '请先解锁水面组件' : '水面组件已移除');
            const instance = active.getScene()?.componentManager.get(current.name) as unknown as { refreshBindings?(): unknown[] } | undefined;
            if (!instance?.refreshBindings) throw new Error('水面组件尚未就绪');
            const surfaces = instance.refreshBindings(); setMessage('水面绑定已刷新' + (Array.isArray(surfaces) ? '，当前 ' + surfaces.length + ' 处水面' : ''));
        } catch (reason) { if (mounted.current && owner.current === active) setError(reason instanceof Error ? reason.message : '重新提取水面失败'); }
        finally { if (mounted.current && owner.current === active) setBusy(false); }
    };
    const saveRules = (rows: WaterRule[]) => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current) throw new Error('水面组件已移除');
            if (current.config.surfaceRules !== rules?.baseline) throw new Error('水面规则已被其他操作修改，请重新打开后编辑');
            session.execute({ type: 'update_component', id: component.id, config: { surfaceRules: rows.map(row => row.value) } }); setRules(null); setRuleError(''); return true;
        } catch (reason) { setRuleError(reason instanceof Error ? reason.message : '保存规则失败'); return false; }
    };
    return <section className="w3dr-water-editor" aria-label="水面配置">{error && <p role="alert" className="w3dr-error">{error}</p>}{message && <p role="status" className="w3dr-property-message">{message}</p>}
        {mismatchedLayer && <p role="alert" className="w3dr-property-message">后期组件“{post.name}”的动态水面层与当前水面层 {String(config.layer)} 不一致。请在后期面板设置相同层，避免水面参与主场景采样。</p>}
        <FieldRow label="水面来源"><Select label="水面来源" value={pickingModel ? 'model' : String(config.geometryType)} options={[{ value: 'plane', label: '平面' }, { value: 'model', label: '模型原水面' }]} disabled={disabled} onValueChange={value => { if (value === 'model' && !bindingComponent(project.components, config.modelRef, 'ModelLoader')) setPickingModel(true); else { setPickingModel(false); commit({ geometryType: value }); } }} /></FieldRow>
        {(config.geometryType === 'model' || pickingModel) && <FieldRow label="厂区模型"><ComponentReference label="厂区模型" type="ModelLoader" value={pickingModel ? '' : config.modelRef} components={project.components} disabled={disabled} onChange={value => { if (!value) setPickingModel(true); else if (commit({ geometryType: 'model', modelRef: value })) setPickingModel(false); }} /></FieldRow>}
        {pickingModel && <p role="status" className="w3dr-property-message">选择模型后一次应用模型来源与绑定；当前水面保持原状态。</p>}
        <FieldRow label="水面预设"><Select label="水面预设" value={String(config.preset)} options={presetOptions} disabled={disabled} onValueChange={value => commit({ preset: value })} /></FieldRow>
        <FieldRow label="匹配材质名" hint="逗号分隔；留空使用水面名称规则"><Input aria-label="匹配材质名" key={JSON.stringify(config.materialNames)} defaultValue={Array.isArray(config.materialNames) ? config.materialNames.join(',') : ''} disabled={disabled} onBlur={event => { const next = parseMaterialNames(event.target.value); if (JSON.stringify(next) !== JSON.stringify(config.materialNames)) commit({ materialNames: next }); }} /></FieldRow>
        <FieldRow label="颜色"><ColorField label="水面颜色" value={String(config.color)} disabled={disabled} onValueChange={value => commit({ color: value })} /></FieldRow>
        {waterNumbers.map(field => <FieldRow key={field.key} label={field.label}><NumericField aria-label={field.label} value={Number(config[field.key])} min={field.min} max={'max' in field ? field.max : undefined} step={field.step} disabled={disabled} onValueCommit={value => value === null ? undefined : commit({ [field.key]: value })} /></FieldRow>)}
        <FieldRow label="平面反射"><Checkbox aria-label="平面反射" checked={config.reflection !== false} disabled={disabled} onCheckedChange={value => commit({ reflection: value === true })} /></FieldRow><FieldRow label="缓存静态反射" hint="动态天空独立更新"><Checkbox aria-label="缓存静态反射" checked={config.reflectionStaticScene === true} disabled={disabled} onCheckedChange={value => commit({ reflectionStaticScene: value === true })} /></FieldRow>
        <div className="w3dr-water-rule-launcher"><span>{Array.isArray(config.surfaceRules) ? config.surfaceRules.length + ' 条匹配规则' : '规则格式待修正'}</span><Button size="sm" disabled={disabled} onClick={() => { setRuleError(''); setRules({ baseline: component.config.surfaceRules, config: component.config }); }}>编辑水面规则</Button></div>
        <details><summary>高级规则 JSON</summary><RawJson label="水面规则原始 JSON" value={component.config.surfaceRules || []} disabled={disabled} onCommit={next => { try { prepareRules(next); return commit({ surfaceRules: next }); } catch (reason) { setError(reason instanceof Error ? reason.message : '规则无效'); return false; } }} /></details>
        <p className="w3dr-property-message">折射复用后期处理的场景颜色与深度。将水面层与后期的动态水面层设为同一层；巡视小窗使用简化水面。</p><Button size="sm" disabled={disabled || busy || !runtime} onClick={() => void refresh()}>{busy ? '正在提取…' : '重新提取原模型水面'}</Button>
        {rules && <WaterRules config={rules.config} disabled={disabled} error={ruleError} onClose={() => { setRules(null); setRuleError(''); }} onSave={saveRules} />}
    </section>;
}
