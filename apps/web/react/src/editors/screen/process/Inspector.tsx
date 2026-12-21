import { useOptionSettingsAI } from '../ai-settings/useOptionSettingsAI';
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { analysisRows, findComponentById, record, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { useComponentPreview } from '../data/provider';
import { PageInsightProvider } from '../charts/analysis/scope';
import { insightStyle } from '../charts/analysis/themes';
import type { InsightTheme } from '../charts/analysis/theme-types';
import { ScaledPreview, SettingsPreview } from '../charts/ScaledPreview';
import { monitorFields } from '../monitor/samples';
import { defaultStatusRules, type StatusRule } from '../monitor/status';
import type { ScreenInspectorProps } from '../types';
import { ProcessDiagramRenderer } from './Renderer';
import { ProcessSettings, ProcessStatusRules } from './Settings';
import { ProcessDataEditor } from './DataEditor';
import { ProcessGraphJson } from './GraphJson';
import { ProcessWorkspace } from './Workspace';
import { createProcessDraft } from './draft';
import { parseProcessGraph, processIssues } from './model';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import './style.css';

export function commitProcessOptions(session: ScreenSession, base: ScreenComponent, option: DataRecord, actor: string) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const document = session.getSnapshot().document, current = findComponentById(document, base.id);
    if (!current || current.option !== base.option || JSON.stringify(current.request) !== JSON.stringify(base.request)) throw Error('组件配置已变化，请关闭后重新打开设置');
    const graph = parseProcessGraph(option.graph), issues = processIssues(graph); if (issues.length) throw Error(issues.join('；'));
    session.updateComponent(base.id, target => { target.option = { ...structuredClone(option), graph }; }, { label: '修改工艺流程配置' });
}
function ProcessDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option)), [tab, setTab] = useState('style'), [error, setError] = useState('');
    const identity = useMemo(() => ({}), []), draft = useMemo(createProcessDraft, [identity]), canvas = session.getSnapshot().document.editCanvasConfig;
    const graphPending = useSyncExternalStore(draft.subscribe, () => {
        const state = draft.getSnapshot();
        return state.graph !== null && JSON.stringify(state.graph) !== JSON.stringify(parseProcessGraph(JSON.parse(state.base)));
    });
    const markDraftInput = useStagedDraftRegistration(graphPending || JSON.stringify(option) !== JSON.stringify(base.option), close);
    useEffect(() => draft.subscribe(() => setError('')), [draft]);
    const preview = useComponentPreview({ ...component, option }), graph = option.graph;
    const edit = (update: (option: DataRecord) => void) => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); };
    const telemetry = { rows: option.dataMode === 'pending' ? [] : analysisRows(preview.component.option.dataset), fields: { ...monitorFields, ...record(option.fields) }, rules: (Array.isArray(option.statusRules) ? option.statusRules : defaultStatusRules) as StatusRule[] };
    const previewPane = <SettingsPreview className="process-settings-preview"><PageInsightProvider identity={identity}><ScaledPreview width={component.attr.w} height={component.attr.h} background={String(canvas.background || '#101923')}><ProcessDiagramRenderer component={preview.component} editing previewing dataState={{ remote: preview.remote, loading: false, error: preview.available ? '' : '当前来源没有可预览数据' }} /></ScaledPreview></PageInsightProvider></SettingsPreview>;
    const ai = useOptionSettingsAI({ component, session, disabled, area: '工艺流程 · ' + tab, option, update: setOption, blockedReason: graphPending ? '请先应用或取消工艺结构草稿。' : undefined });
    return <DialogContent title="工艺流程设置" headerActions={ai.action} description="配置工艺结构、设备状态与连接规则，确认后形成一次页面修改。" className="process-settings-dialog" onInputCapture={markDraftInput}>{ai.panel}
        <fieldset disabled={disabled} className="process-settings-body"><Tabs value={tab} onValueChange={setTab}>
            <TabsList aria-label="工艺流程配置"><TabsTrigger value="style">展示与状态</TabsTrigger><TabsTrigger value="data">状态数据</TabsTrigger><TabsTrigger value="structure">结构画布</TabsTrigger><TabsTrigger value="json">结构导入导出</TabsTrigger></TabsList>
            <TabsContent value="style"><div className="process-settings-columns screen-settings-preview-layout">{previewPane}<div className="process-settings-fields"><ProcessSettings option={option} edit={edit} /><ProcessStatusRules option={option} edit={edit} /></div></div></TabsContent>
            <TabsContent value="data"><div className="process-settings-columns screen-settings-preview-layout">{previewPane}<div className="process-settings-fields"><ProcessDataEditor option={option} edit={edit} /></div></div></TabsContent>
            <TabsContent value="structure"><ProcessWorkspace identity={identity} graph={graph} heading="工艺结构画布" style={insightStyle(option.themePreset as InsightTheme, String(option.density || 'standard')) as CSSProperties} interactive={!disabled} editable={!disabled} showPortLabels={option.showPortLabels !== false} telemetry={telemetry} draft={draft} commit={(graph, expected) => { if (JSON.stringify(option.graph) !== expected) throw Error('结构已变化，请重新读取'); edit(option => { option.graph = graph; }); }} /></TabsContent>
            <TabsContent value="json" forceMount hidden={tab !== 'json'}><div className="process-settings-fields"><ProcessGraphJson graph={graph} draft={draft} change={graph => edit(option => { option.graph = graph; })} /></div></TabsContent>
        </Tabs></fieldset>{error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={() => {
            try { if (draft.getSnapshot().graph) throw Error('请先校验并应用或取消流程编辑'); commitProcessOptions(session, base, option, actor); close(); }
            catch (reason) { setError(reason instanceof Error ? reason.message : '工艺配置修改失败'); }
        }}>确认修改</Button></div>
    </DialogContent>;
}
export function ProcessDiagramInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false);
    return <><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开工艺流程设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <ProcessDialog {...props} close={() => setOpen(false)} />}</Dialog></>;
}
