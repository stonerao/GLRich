import { useOptionSettingsAI } from '../ai-settings/useOptionSettingsAI';
import { useMemo, useState } from 'react';
import { analysisRows, findComponentById, walkComponents, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { useComponentPreview } from '../data/provider';
import { PageInsightProvider } from '../charts/analysis/scope';
import { ScaledPreview, SettingsPreview } from '../charts/ScaledPreview';
import { ProcessStatusRules } from '../process/Settings';
import type { ScreenInspectorProps } from '../types';
import { FloorPlanRenderer } from './Renderer';
import { useStagedDraftRegistration } from './points/navigation';
import { planNodes, type FloorPlanOption } from './model';
import { FloorPlanDataEditor, FloorPlanSettings, FloorResourceSettings } from './Settings';
import './style.css';

export function commitFloorPlanOptions(session: ScreenSession, base: ScreenComponent, option: DataRecord, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || JSON.stringify(current.request) !== JSON.stringify(base.request)) throw Error('组件配置已变化，请重新打开设置');
    if (option.mode !== 'point-edit') planNodes(option.dataMode === 'pending' ? [] : analysisRows(option.dataset), option as unknown as FloorPlanOption);
    session.updateComponent(base.id, component => { component.option = structuredClone(option); }, { label: '修改楼层平面配置' });
}
function FloorPlanDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option)), [tab, setTab] = useState('style'), [error, setError] = useState(''), [calibrationPending, setCalibrationPending] = useState(false), identity = useMemo(() => ({}), []);
    const markDraftInput = useStagedDraftRegistration(calibrationPending || JSON.stringify(option) !== JSON.stringify(base.option), close);
    const preview = useComponentPreview({ ...component, option }), canvas = session.getSnapshot().document.editCanvasConfig;
    const edit = (update: (option: DataRecord) => void) => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); };
    const ai = useOptionSettingsAI({ component, session, disabled, area: '楼层平面 · ' + tab, option, update: setOption, blockedReason: calibrationPending ? '请先应用或取消标定草稿。' : undefined });
    return <DialogContent title="楼层平面设置" headerActions={ai.action} description="配置平面资源、标定和实体数据，确认后形成一次页面修改。" className="floor-plan-settings-dialog" onInputCapture={markDraftInput}>{ai.panel}<fieldset disabled={disabled}><Tabs value={tab} onValueChange={setTab}><TabsList aria-label="楼层平面配置"><TabsTrigger value="style">展示与联动</TabsTrigger><TabsTrigger value="floors">楼层与标定</TabsTrigger><TabsTrigger value="data">实体数据</TabsTrigger><TabsTrigger value="status">状态映射</TabsTrigger></TabsList><div className="floor-plan-settings-columns screen-settings-preview-layout"><SettingsPreview className="floor-plan-settings-preview"><PageInsightProvider identity={identity}><ScaledPreview width={component.attr.w} height={component.attr.h} background={String(canvas.background || '#101923')}><FloorPlanRenderer component={preview.component} editing previewing dataState={{ remote: preview.remote, loading: false, error: preview.available ? '' : '当前来源没有可预览数据' }} /></ScaledPreview></PageInsightProvider></SettingsPreview><div className="floor-plan-settings-fields"><TabsContent value="style"><FloorPlanSettings option={option} edit={edit} scenes={[...walkComponents(session.getSnapshot().document.componentList)].filter(item => (item.key || item.chartConfig?.key) === 'W3DEditor').map(item => ({ id: item.id, title: String(item.chartConfig?.title || item.id) }))} /></TabsContent><TabsContent value="floors" forceMount hidden={tab !== 'floors'}><FloorResourceSettings pending={setCalibrationPending} option={option} edit={edit} projectId={String(canvas.projectId || '')} /></TabsContent><TabsContent value="data"><FloorPlanDataEditor option={option} edit={edit} /></TabsContent><TabsContent value="status"><ProcessStatusRules option={option} edit={edit} /></TabsContent></div></div></Tabs></fieldset>{error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => { try { if (calibrationPending) throw Error('请先校验并应用或清除未应用的标定'); commitFloorPlanOptions(session, base, option, actor); close(); } catch (reason) { setError(reason instanceof Error ? reason.message : '楼层配置修改失败'); } }}>确认修改</Button></div></DialogContent>;
}
export function FloorPlanInspector(props: ScreenInspectorProps) { const [open, setOpen] = useState(false); return <><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开楼层平面设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <FloorPlanDialog {...props} close={() => setOpen(false)} />}</Dialog></>; }
