import { useState } from 'react';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import type { DataRecord } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { useComponentPreview } from '../data/provider';
import { ScaledPreview, SettingsPreview } from '../charts/ScaledPreview';
import type { ScreenInspectorProps } from '../types';
import { ThreeEarthRenderer } from './Renderer';
import { EarthRouteFields, type EditEarth } from './Fields';
import { commitEarthOptions } from './commit';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { earthSettingsFields } from '../ai-settings/fields';
import { useSettingsAI } from '../ai-settings/useSettingsAI';
import './style.css';

function EarthDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option)), [tab, setTab] = useState('routes'), [raw, setRaw] = useState<string | null>(null), [error, setError] = useState('');
    const markDraftInput = useStagedDraftRegistration(raw !== null || JSON.stringify(option) !== JSON.stringify(base.option), close);
    const preview = useComponentPreview({ ...component, option }), edit: EditEarth = update => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); };
    const ai = useSettingsAI({ component, session, disabled, area: tab === 'json' ? '航线配置 JSON' : '航线数据', draft: option, update: setOption, fields: earthSettingsFields,
        blockedReason: raw !== null ? '请先应用或放弃 JSON 编辑。' : undefined });
    return <DialogContent className="earth-settings-dialog" title="三维地球设置" headerActions={ai.action} onInputCapture={markDraftInput} description="编辑始发地、目的地与真实坐标，确认后形成一次页面修改。">{ai.panel}<fieldset disabled={disabled}><div className="earth-settings-columns screen-settings-preview-layout"><SettingsPreview className="earth-preview"><div className="earth-scaled-preview"><ScaledPreview width={component.attr.w} height={component.attr.h} background="#101923"><ThreeEarthRenderer component={preview.component} editing previewing /></ScaledPreview></div><p className="muted">可旋转与缩放预览。{preview.remote ? '当前预览读取运行数据，航线编辑调整静态后备数据。' : '数据修改仅在此预览，取消后放弃。'}</p></SettingsPreview>
        <Tabs className="earth-editor" value={tab} onValueChange={setTab}><TabsList aria-label="地球配置"><TabsTrigger value="routes">航线数据</TabsTrigger><TabsTrigger value="json">完整 JSON</TabsTrigger></TabsList><div className="earth-settings-fields"><TabsContent value="routes"><EarthRouteFields option={option} edit={edit} /></TabsContent><TabsContent value="json"><Textarea aria-label="三维地球完整配置 JSON" rows={24} value={raw ?? JSON.stringify(option, null, 2)} onChange={event => setRaw(event.target.value)} />{raw !== null && <div className="earth-actions"><Button onClick={() => { setRaw(null); setError(''); }}>放弃 JSON 编辑</Button><Button onClick={() => { try { const value: unknown = JSON.parse(raw); if (!value || typeof value !== 'object' || Array.isArray(value)) throw Error('完整配置必须是 JSON 对象'); setOption(value as DataRecord); setRaw(null); setError(''); } catch (reason) { setError(reason instanceof Error ? reason.message : 'JSON 无效'); } }}>应用 JSON 到暂存</Button></div>}</TabsContent></div></Tabs></div></fieldset>
        {error && <p className="form-error" role="alert">{error}</p>}<div className="earth-dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => { try { if (raw !== null) throw Error('请先应用或放弃 JSON 编辑'); commitEarthOptions(session, base, option, actor); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : '修改地球配置失败'); } }}>确认修改</Button></div></DialogContent>;
}
export function ThreeEarthInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false);
    return <><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开三维地球设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <EarthDialog {...props} close={() => setOpen(false)} />}</Dialog></>;
}
