import { useEffect, useRef, useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input, Textarea } from '@w3d/ui';
import type { AssetHost } from '@w3d/contracts';
import { asRecord, mergeConfig, type Config, type W3DComponent, type W3DSession } from '../../../core/index.js';
import type { W3DRuntime } from '../../../runtime/scene.js';
import { ResourcePicker, type AssetPickerRequest } from '../../ResourcePicker.js';
import { applySurfaceRules, surfaceDraft, surfaceRulesText } from './data.js';

export interface ModelSurfaceAssets { projectId: string; host?: AssetHost; assetUrlResolver?: unknown }
export interface SurfaceInstance { getMaterialStatus(): Config; isLoading?: boolean; loadError?: unknown }
const textures = [['color', '草地颜色贴图'], ['normal', '草地法线贴图'], ['roughness', '草地粗糙度贴图']] as const;
export function SurfaceSettings({ component, session, runtime, assets, onClose }: { component: W3DComponent; session: W3DSession; runtime: W3DRuntime | null; assets?: ModelSurfaceAssets; onClose(): void }) {
    const [draft, setDraft] = useState(() => surfaceDraft(component.config)), [rulesText, setRulesText] = useState(() => surfaceRulesText(surfaceDraft(component.config))), [advanced, setAdvanced] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false), [picker, setPicker] = useState<AssetPickerRequest | null>(null), baseline = useRef([component.config.surfaceProfile, component.config.replaceMaterial]), ticket = useRef(0), mounted = useRef(false);
    useEffect(() => { mounted.current = true; setBusy(false); return () => { mounted.current = false; ticket.current++; }; }, [runtime]);
    const target = () => { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (!current) throw new Error('模型组件已移除'); if (current.locked) throw new Error('请先解锁模型组件'); if (current.config.surfaceProfile !== baseline.current[0] || current.config.replaceMaterial !== baseline.current[1]) throw new Error('表面配置已被其他操作修改，请重新载入后保存'); return current; };
    const save = async () => {
        const turn = ++ticket.current; setBusy(true);
        try {
            const current = target(), surfaceProfile = applySurfaceRules(draft, rulesText);
            session.execute({ type: 'update_component', id: current.id, config: { surfaceProfile } });
            const authored = session.getSnapshot().document.components.find(item => item.id === component.id)!; baseline.current = [authored.config.surfaceProfile, authored.config.replaceMaterial];
            await runtime?.update(session.getSnapshot().document);
            if (!mounted.current || turn !== ticket.current) return;
            const latest = session.getSnapshot().document.components.find(item => item.id === component.id); if (!latest) return;
            const instance = runtime?.getScene()?.componentManager.get(latest.name) as unknown as SurfaceInstance | null, surface = asRecord(instance?.getMaterialStatus().surface);
            if (surface.state === 'error' || instance?.loadError) throw new Error(String(surface.error || instance?.loadError));
            setError(''); onClose();
        } catch (reason) { if (mounted.current && turn === ticket.current) setError(reason instanceof Error ? reason.message : '表面配置保存失败'); }
        finally { if (mounted.current && turn === ticket.current) setBusy(false); }
    };
    const disabled = component.locked || busy;
    return <><Dialog open={picker === null} onOpenChange={open => { if (!open) onClose(); }}><DialogContent title="工业表面策略" description="按材质名称及网格白名单设置表面；保存前的贴图和规则只保留在草稿中。" className="w3dr-model-surface-modal">
        <FieldRow label="启用铝厂材质策略"><Checkbox aria-label="启用铝厂材质策略" checked={draft.enabled === true} disabled={disabled} onCheckedChange={value => setDraft(previous => ({ ...previous, enabled: value === true }))} /></FieldRow><p className="w3dr-property-message">树冠和水面由各自组件负责。关闭策略后重新加载原模型材质。</p>
        <div className="w3dr-model-surface-fields">{textures.map(([key, label]) => <FieldRow label={label} key={key}><div className="w3dr-camera-url"><Input aria-label={label} value={String(asRecord(draft.grassTextures)[key] ?? '')} disabled={disabled} placeholder="asset://… 或纹理资源 URL" onChange={event => setDraft(previous => mergeConfig(previous, { grassTextures: { [key]: event.target.value } }))} /><Button size="sm" disabled={disabled} onClick={() => setPicker({ field: key, category: 'texture', label: '纹理资源', currentValue: String(asRecord(draft.grassTextures)[key] || '') })}>{'选择' + label}</Button></div></FieldRow>)}</div>
        <p className="w3dr-property-message">草地法线使用源 DirectX 方向 [0.18, -0.18]。烘焙贴图请另选“明暗与色彩分离”，按源资源使用 UV 1、关闭 flipY、线性 sRGB。</p><Button size="sm" onClick={() => setAdvanced(value => !value)}>{advanced ? '收起' : '编辑'}网格白名单与材质规则</Button>
        {advanced && <FieldRow label="规则 JSON" hint="rules 按 match 正则顺序匹配，可用 meshNames/meshPattern 限定网格；空数组保留空规则，null 使用源默认规则。"><Textarea aria-label="表面规则 JSON" value={rulesText} rows={13} spellCheck={false} disabled={disabled} onChange={event => setRulesText(event.target.value)} /></FieldRow>}
        {error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button disabled={busy} onClick={() => { const current = session.getSnapshot().document.components.find(item => item.id === component.id); if (current) { const next = surfaceDraft(current.config); baseline.current = [current.config.surfaceProfile, current.config.replaceMaterial]; setDraft(next); setRulesText(surfaceRulesText(next)); setError(''); } }}>重新载入</Button><Button onClick={onClose}>取消表面配置</Button><Button variant="primary" disabled={disabled} onClick={() => void save()}>保存并应用表面策略</Button></div>
    </DialogContent></Dialog>{picker && <ResourcePicker request={picker} projectId={assets?.projectId || ''} host={assets?.host} assetUrlResolver={assets?.assetUrlResolver} onClose={() => setPicker(null)} onConfirm={asset => { target(); setDraft(previous => mergeConfig(previous, { grassTextures: { [picker.field]: asset.url } })); setPicker(null); }} />}</>;
}
