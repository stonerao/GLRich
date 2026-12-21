import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, NumericField, Select, Textarea } from '@w3d/ui';
import { configureVegetation } from '@w3d/components/catalog';
import { fieldPatch, mergeConfig, readPath, type Config, type W3DComponent, type W3DSession } from '../../core/index.js';
import { distributionModes, frozenDistribution, generationNumbers, settingsNumbers, vegetationDraft, type TreeRecord } from './data.js';

export function VegetationSettings({ component, session, ready, readInstances, onClose }: { component: W3DComponent; session: W3DSession; ready: boolean; readInstances(): TreeRecord[]; onClose(): void }) {
    const [baseline] = useState(component.config), [draft, setDraft] = useState(() => vegetationDraft(component.config)), [error, setError] = useState(''), [showRaw, setShowRaw] = useState(false), [raw, setRaw] = useState(() => JSON.stringify(vegetationDraft(component.config), null, 2)), [rawDirty, setRawDirty] = useState(false), disabled = component.locked;
    const update = (patch: Config) => { setDraft(previous => mergeConfig(previous, patch)); setError(''); };
    const applyRaw = () => { try { const parsed: unknown = JSON.parse(raw); if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('完整配置必须是对象'); const candidate = vegetationDraft(parsed as Config); configureVegetation(candidate); setDraft(candidate); setRawDirty(false); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '完整配置无效'); } };
    const freeze = () => { try { const next = mergeConfig(draft, frozenDistribution(draft, readInstances())); setDraft(next); setRaw(JSON.stringify(next, null, 2)); setRawDirty(false); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : '读取当前分布失败'); } };
    const save = () => {
        try {
            const current = session.getSnapshot().document.components.find(item => item.id === component.id);
            if (!current) throw new Error('植被组件已移除');
            if (current.config !== baseline) throw new Error('植被配置已被其他操作修改，请重新打开后编辑');
            session.execute({ type: 'update_component', id: component.id, config: draft }); onClose();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '保存植被配置失败'); }
    };
    const numberFields = draft.distribution === 'generated' ? [...settingsNumbers, ...generationNumbers] : settingsNumbers;
    return <Dialog open onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="植被分布与渲染" description="调整分布、LOD 与阴影；保存当前分布会读取真实逐树记录，取消不写入配置。" className="w3dr-vegetation-settings">
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-vegetation-settings-body"><div className="w3dr-vegetation-grid"><FieldRow label="分布模式"><Select label="分布模式" value={String(draft.distribution)} options={distributionModes} disabled={disabled} onValueChange={value => update({ distribution: value })} /></FieldRow>
            {numberFields.map(field => <FieldRow label={field.label} key={field.key}><NumericField aria-label={field.label} value={Number(readPath(draft, field.key))} min={field.min} max={'max' in field ? field.max : undefined} step={'step' in field ? field.step : 0.1} disabled={disabled} onValueCommit={value => { if (value !== null) update(fieldPatch(field.key, value)); }} /></FieldRow>)}
            {[['shadow.enabled', '地面遮蔽'], ['shadow.castShadow', '近景投射阴影'], ['terrain.enabled', '外围连续地面']].map(([key, label]) => <FieldRow key={key} label={label}><Checkbox aria-label={label} checked={readPath(draft, key) === true} disabled={disabled} onCheckedChange={value => update(fieldPatch(key, value === true))} /></FieldRow>)}
        </div>{draft.distribution === 'generated' && <p className="w3dr-property-message">草地覆盖图排除道路和建筑，同一模型与种子产生同一逐树序列。</p>}
        <div className="w3dr-vegetation-actions"><Button size="sm" disabled={disabled || !ready} onClick={freeze}>保存当前逐树分布</Button><Button size="sm" disabled={disabled} onClick={() => { if (!showRaw && !rawDirty) setRaw(JSON.stringify(draft, null, 2)); setShowRaw(!showRaw); }}>{showRaw ? '收起完整配置' : '编辑完整配置'}</Button></div>
        {showRaw && <div className="w3dr-vegetation-raw"><FieldRow label="完整配置 JSON" hint="包含模型资源、图集、生成规则或固定分布；修改后应用到表单"><Textarea aria-label="植被完整配置 JSON" value={raw} rows={12} spellCheck={false} disabled={disabled} onChange={event => { setRaw(event.target.value); setRawDirty(true); setError(''); }} /></FieldRow><Button size="sm" disabled={disabled} onClick={applyRaw}>应用到表单</Button></div>}
        {rawDirty && <p className="w3dr-property-message">完整配置有未应用的修改，请打开并应用到表单后保存，或取消本次编辑。</p>}</div>
        <div className="w3dr-dialog-actions"><Button onClick={onClose}>取消</Button><Button variant="primary" disabled={disabled || rawDirty} onClick={save}>保存植被配置</Button></div>
    </DialogContent></Dialog>;
}
