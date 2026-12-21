import { useState } from 'react';
import { Button, Dialog, DialogContent, FieldRow, Input, Textarea } from '@w3d/ui';
import { asRecord, type W3DProject } from '../../../core/index.js';

export function SourceGlobalPreview({ project }: { project: W3DProject }) {
    const [open, setOpen] = useState(false), config = asRecord(project.dataSourceConfig);
    return <><Button size="sm" onClick={() => setOpen(true)}>查看全局配置</Button><Dialog open={open} onOpenChange={setOpen}><DialogContent title="全局数据源配置" description="查看当前工程共用的服务地址、超时和请求头。" className="w3dr-source-global-preview">
        {[[config.baseUrl ?? project.apiBaseUrl ?? '', 'HTTP 服务地址'], [config.websocketUrl ?? '', 'WebSocket 服务地址'], [config.mqttUrl ?? '', 'MQTT Broker 地址'], [config.timeout ?? 30, '默认超时（秒）']].map(([value, label]) => <FieldRow key={String(label)} label={String(label)}><Input aria-label={'查看' + String(label)} value={String(value)} readOnly /></FieldRow>)}
        <FieldRow label="公共请求头"><Textarea aria-label="查看公共请求头" rows={6} readOnly value={JSON.stringify(Array.isArray(config.headers) ? config.headers : [], null, 2)} /></FieldRow><div className="w3dr-dialog-actions"><Button onClick={() => setOpen(false)}>关闭全局配置</Button></div>
    </DialogContent></Dialog></>;
}
