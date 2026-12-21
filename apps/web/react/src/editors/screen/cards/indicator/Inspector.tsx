import { useOptionSettingsAI } from '../../ai-settings/useOptionSettingsAI';
import { useMemo, useState } from 'react';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger, Textarea } from '@w3d/ui';
import { findComponentById, type DataRecord, type ScreenComponent, type ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../../api/client';
import { useComponentPreview } from '../../data/provider';
import { PageInsightProvider } from '../../charts/analysis/scope';
import { ScaledPreview, SettingsPreview } from '../../charts/ScaledPreview';
import type { ScreenInspectorProps } from '../../types';
import { IndicatorCardRenderer } from './Renderer';
import { IndicatorSettings } from './Settings';
import { IndicatorDataEditor } from './DataEditor';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import './style.css';

export function commitIndicatorOptions(session: ScreenSession, component: ScreenComponent, option: DataRecord, actor: string | null) {
    if (readToken() !== actor) throw Error('登录身份已变化，请重新打开设置');
    const snapshot = session.getSnapshot(), current = findComponentById(snapshot.document, component.id);
    if (!current || current.option !== component.option || JSON.stringify(current.request) !== JSON.stringify(component.request)) throw Error('组件配置已变化，请关闭后重新打开设置');
    session.updateComponent(component.id, target => { target.option = structuredClone(option); }, { label: '修改指标卡配置' });
}
function IndicatorDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState(() => structuredClone(component.option));
    const [raw, setRaw] = useState<string | null>(null), [error, setError] = useState(''), [tab, setTab] = useState('style');
    const markDraftInput = useStagedDraftRegistration(raw !== null && raw !== JSON.stringify(option, null, 2) || JSON.stringify(option) !== JSON.stringify(base.option), close);
    const identity = useMemo(() => ({}), []), current = { ...component, option }, preview = useComponentPreview(current);
    const canvas = session.getSnapshot().document.editCanvasConfig;
    const edit = (update: (draft: DataRecord) => void) => { setOption(before => { const next = structuredClone(before); update(next); return next; }); setError(''); };
    const applyJson = () => {
        try {
            const parsed: unknown = JSON.parse(raw ?? '');
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('配置需要 JSON 对象');
            setOption(parsed as DataRecord);
            setRaw(null);
            setError('');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : 'JSON 配置无效');
        }
    };
    const confirm = () => {
        try {
            if (raw !== null) throw Error('请先应用或取消 JSON 编辑');
            commitIndicatorOptions(session, base, option, actor);
            close();
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '指标卡修改失败');
        }
    };
    const ai = useOptionSettingsAI({ component, session, disabled, area: '指标卡设置', option, update: setOption, staticData: true, blockedReason: raw !== null && raw !== JSON.stringify(option, null, 2) ? '请先应用或取消高级 JSON 编辑。' : undefined });
    return <DialogContent title="指标卡设置" headerActions={ai.action} className="screen-indicator-settings" onInputCapture={markDraftInput}>{ai.panel}
        <Tabs value={tab} onValueChange={setTab} className="screen-indicator-settings-tabs">
            <TabsList aria-label="指标卡配置">
                <TabsTrigger value="style" disabled={disabled}>样式与比较</TabsTrigger>
                <TabsTrigger value="data" disabled={disabled}>静态数据</TabsTrigger>
                <TabsTrigger value="advanced" disabled={disabled}>高级</TabsTrigger>
            </TabsList>
            <div className="screen-indicator-settings-body screen-settings-preview-layout">
                <fieldset disabled={disabled} className="screen-indicator-settings-fields">
                    <TabsContent value="style"><IndicatorSettings option={option} edit={edit} projectId={String(canvas.projectId || '')} disabled={disabled} /></TabsContent>
                    <TabsContent value="data"><IndicatorDataEditor option={option} edit={edit} /></TabsContent>
                    <TabsContent value="advanced">
                        {raw === null ? <Button onClick={() => setRaw(JSON.stringify(option, null, 2))}>编辑配置 JSON</Button> : <>
                            <Textarea aria-label="指标卡配置 JSON" value={raw} onChange={event => setRaw(event.target.value)} rows={18} />
                            <div className="dialog-actions">
                                <Button onClick={() => { setRaw(null); setError(''); }}>取消 JSON 编辑</Button>
                                <Button onClick={applyJson}>应用到预览</Button>
                            </div>
                        </>}
                    </TabsContent>
                </fieldset>
                <SettingsPreview className="screen-indicator-settings-preview">
                    <div className="screen-indicator-settings-stage">
                        <PageInsightProvider identity={identity}>
                            <ScaledPreview width={component.attr.w} height={component.attr.h} background={String(canvas.background || '#101923')}>
                                <IndicatorCardRenderer component={preview.component} editing previewing dataState={{ remote: preview.remote, loading: false, error: preview.available ? '' : '当前来源没有可预览数据' }} />
                            </ScaledPreview>
                        </PageInsightProvider>
                    </div>
                </SettingsPreview>
            </div>
        </Tabs>
        <footer className="screen-indicator-settings-footer">
            {error && <p className="form-error" role="alert">{error}</p>}
            <div className="dialog-actions">
                <Button onClick={close}>取消</Button>
                <Button variant="primary" disabled={disabled} onClick={confirm}>确认修改</Button>
            </div>
        </footer>
    </DialogContent>;
}
export function IndicatorCardInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false);
    return <>
        <div className="screen-indicator-settings-launch">
            <Button disabled={props.disabled} onClick={() => setOpen(true)}>打开指标卡设置</Button>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>{open && <IndicatorDialog {...props} close={() => setOpen(false)} />}</Dialog>
    </>;
}
