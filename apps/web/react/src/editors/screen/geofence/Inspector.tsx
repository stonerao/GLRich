import { useOptionSettingsAI } from '../ai-settings/useOptionSettingsAI';
import { useMemo, useState } from 'react';
import { analysisRows, findComponentById, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { useComponentPreview } from '../data/provider';
import { PageInsightProvider } from '../charts/analysis/scope';
import { ScaledPreview, SettingsPreview } from '../charts/ScaledPreview';
import { ChartFields, ChartSection } from '../charts/Fields';
import { number, select, text } from '../charts/schema';
import type { ScreenInspectorProps } from '../types';
import { fenceDefinitions, fenceFields, geofenceSample, type GeofenceOption } from './model';
import { GeofenceRenderer } from './Renderer';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import { GeofenceDataEditor, GeofenceDatasetJson } from './DataEditor';

export function commitGeofenceOptions(session: ScreenSession, base: ScreenComponent, option: DataRecord, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || JSON.stringify(current.request) !== JSON.stringify(base.request)) throw Error('围栏配置已变化，请重新打开设置');
    new Intl.DateTimeFormat('zh-CN', { timeZone: String(option.timeZone) }).format(0);
    if (option.dataMode !== 'pending') fenceDefinitions(analysisRows(option.dataset), option as unknown as GeofenceOption);
    session.updateComponent(base.id, component => { component.option = structuredClone(option); }, { label: '修改电子围栏配置' });
}
function Settings({ option, edit }: { option: DataRecord; edit: (update: (draft: DataRecord) => void) => void }) {
    return <><ChartSection title="围栏展示"><ChartFields option={option} edit={edit} fields={[
        text('heading', '标题', '电子围栏'), select('themePreset', '主题', [['bi-light', '浅色 BI'], ['industrial-dark', '深色工业'], ['command-dark', '深色指挥'], ['alumina', '铝厂源主题']], 'industrial-dark'), select('density', '密度', [['compact', '紧凑'], ['standard', '标准'], ['comfortable', '宽松']], 'standard'),
        select('eventSource', '事件来源', [['positions', '按可信位置判定'], ['provided', '读取业务系统事件']], 'positions'), number('pageSize', '每页事件数', 30, 10, 100), text('interactionScope', '实体联动组'), text('timeScope', '时间联动组'), text('sceneRef', '目标三维场景'), text('timeZone', '显示时区', 'Asia/Shanghai'), number('staleAfterSeconds', '过期阈值（秒，0 不检查）', 0, 0), text('updatedAt', '可信更新时间'), select('dataMode', '数据模式', [['pending', '待接入'], ['sample', '示例'], ['bound', '真实来源']], 'pending')
    ]} /><div className="fence-editor-actions"><Button size="sm" onClick={() => edit(draft => { Object.assign(draft, { dataset: geofenceSample(), fields: structuredClone(fenceFields), dataMode: 'sample', currentFence: null, currentEvent: '', eventSource: 'positions', updatedAt: '' }); })}>载入围栏示例</Button><Button size="sm" onClick={() => edit(draft => { Object.assign(draft, { dataset: null, dataMode: 'pending', currentFence: null, currentEvent: '', updatedAt: '' }); })}>设为待接入</Button></div><p className="muted">历史范围和游标只读取同模式时间通道；示例不控制真实场景。位置记录不跨采样缺口推断进出，业务事件直接采用来源。</p></ChartSection><ChartSection title="字段映射"><ChartFields option={option} edit={edit} fields={[text('fields.fence', '围栏引用字段', 'fence'), text('fields.name', '围栏名称字段', 'name'), text('fields.entity', '选择实体字段', 'entity'), text('fields.time', '选择时间字段', 'time')]} /><p className="muted">positions／events 的嵌套字段沿用固定协议，业务实体与三维映射分别声明。</p></ChartSection></>;
}
function GeofenceDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option)), [tab, setTab] = useState('style'), [pending, setPending] = useState(false), [error, setError] = useState(''), identity = useMemo(() => ({}), []), canvas = session.getSnapshot().document.editCanvasConfig, preview = useComponentPreview({ ...component, option });
    const markDraftInput = useStagedDraftRegistration(pending || JSON.stringify(option) !== JSON.stringify(base.option), close);
    const edit = (update: (draft: DataRecord) => void) => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); };
    const ai = useOptionSettingsAI({ component, session, disabled, area: '电子围栏 · ' + tab, option, update: setOption, blockedReason: pending ? '请先处理未应用的边界配置。' : undefined });
    return <DialogContent title="电子围栏设置" headerActions={ai.action} description="配置可信边界、观测或业务事件，校验确认后形成一次页面修改。" className="geofence-settings-dialog" onInputCapture={markDraftInput}>{ai.panel}<fieldset disabled={disabled}><Tabs value={tab} onValueChange={setTab}><TabsList aria-label="电子围栏配置"><TabsTrigger value="style">展示与字段</TabsTrigger><TabsTrigger value="data">围栏与观测</TabsTrigger><TabsTrigger value="json">完整来源 JSON</TabsTrigger></TabsList><div className="geofence-settings-columns screen-settings-preview-layout"><SettingsPreview className="geofence-settings-preview"><PageInsightProvider identity={identity}><ScaledPreview width={component.attr.w} height={component.attr.h} background={String(canvas.background || '#101923')}><GeofenceRenderer component={preview.component} editing previewing dataState={{ remote: preview.remote, loading: false, error: preview.available ? '' : '当前来源没有可预览数据' }} /></ScaledPreview></PageInsightProvider></SettingsPreview><div className="geofence-settings-fields"><TabsContent value="style"><Settings option={option} edit={edit} /></TabsContent><TabsContent value="data"><GeofenceDataEditor option={option} edit={edit} /></TabsContent><TabsContent value="json" forceMount hidden={tab !== 'json'}><GeofenceDatasetJson option={option} edit={edit} pending={setPending} /></TabsContent></div></div></Tabs></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => { try { if (pending) throw Error('请先校验并应用或放弃 JSON 修改'); commitGeofenceOptions(session, base, option, actor); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : '围栏修改失败'); } }}>确认修改</Button></div></DialogContent>;
}
export function GeofenceInspector(props: ScreenInspectorProps) { const [open, setOpen] = useState(false); return <><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开电子围栏设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <GeofenceDialog {...props} close={() => setOpen(false)} />}</Dialog></>; }
