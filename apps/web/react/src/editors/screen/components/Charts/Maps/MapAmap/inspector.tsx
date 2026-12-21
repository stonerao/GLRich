import { useOptionSettingsAI } from '../../../../ai-settings/useOptionSettingsAI';
import { useState } from 'react';
import { findComponentById, type DataRecord } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { readToken } from '../../../../../../api/client';
import type { ScreenInspectorProps } from '../../../../types';
import { AmapSettings } from '../../../../maps/amap/Settings';
import { AmapDataEditor } from '../../../../maps/amap/DataEditor';
import { useStagedDraftRegistration } from '../../../../plan/points/navigation';
import '../../../../charts/styles.css';
import './style.css';

function AmapDialog({ component, session, disabled, close }: ScreenInspectorProps & { close: () => void }) {
    const [base] = useState(component), [actor] = useState(readToken), [option, setOption] = useState<DataRecord>(() => structuredClone(component.option)), [error, setError] = useState('');
    const markDraftInput = useStagedDraftRegistration(JSON.stringify(option) !== JSON.stringify(base.option), close);
    const edit = (update: (draft: DataRecord) => void) => setOption(before => { const next = structuredClone(before); update(next); return next; });
    const apply = () => {
        try {
            if (disabled) throw Error('当前为只读模式');
            if (readToken() !== actor) throw Error('登录身份已改变，请重新打开地图设置');
            const snapshot = session.getSnapshot(), current = findComponentById(snapshot.document, component.id);
            if (!current || current.option !== base.option) throw Error('地图配置已改变，请关闭后重新打开设置');
            session.updateComponent(component.id, draft => { draft.option = option; }, { label: '修改高德地图设置' }); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '应用地图设置失败'); }
    };
    const ai = useOptionSettingsAI({ component, session, disabled, area: '高德地图设置', option, update: setOption });
    return <DialogContent className="amap-style-dialog" title="高德地图设置" headerActions={ai.action} onInputCapture={markDraftInput} description="保留默认视角、地图图层和标记配置；确认后作为一次编辑，可撤销。">{ai.panel}<div className="amap-style-body"><Tabs defaultValue="settings"><TabsList><TabsTrigger value="settings">地图与图层</TabsTrigger><TabsTrigger value="data">标记数据</TabsTrigger></TabsList><TabsContent value="settings"><AmapSettings option={option} edit={edit} /></TabsContent><TabsContent value="data"><AmapDataEditor option={option} edit={edit} /></TabsContent></Tabs></div>
        {error && <p className="form-error" role="alert">{error}</p>}<div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="primary" disabled={disabled} onClick={apply}>确认</Button></div></DialogContent>;
}
export function MapAmapInspector(props: ScreenInspectorProps) {
    const [open, setOpen] = useState(false);
    return <div className="inspector-section"><Button disabled={props.disabled} onClick={() => setOpen(true)}>打开高德地图设置</Button><Dialog open={open} onOpenChange={setOpen}>{open && <AmapDialog {...props} close={() => setOpen(false)} />}</Dialog></div>;
}
