import { useState, useSyncExternalStore } from 'react';
import { createProtocolConnection, createProtocolPoint } from '@w3d/model';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input, NumericField, Select, Textarea } from '@w3d/ui';
import { asRecord, saveProtocolConnection, type Config, type W3DSession } from '../../../core/index.js';

export const protocolOptions = [{ value: 'opcua', label: 'OPC UA' }, { value: 'modbus-tcp', label: 'Modbus TCP' }, { value: 'bacnet-ip', label: 'BACnet/IP' }, { value: 'siemens-s7', label: 'Siemens S7' }, { value: 'edge-gateway', label: '边缘网关' }];
const types = [{ value: 'number', label: '数值' }, { value: 'boolean', label: '布尔' }, { value: 'string', label: '字符串' }, { value: 'json', label: 'JSON' }];
const placeholders: Record<string, string> = { opcua: 'opc.tcp://127.0.0.1:4840', 'modbus-tcp': '127.0.0.1:502', 'bacnet-ip': '127.0.0.1:47808', 'siemens-s7': '127.0.0.1:102', 'edge-gateway': 'https://gateway.example.com/protocol' };

export function ProtocolConnectionForm({ session, initial, expectedConfig, onClose }: { session: W3DSession; initial?: Config; expectedConfig: unknown; onClose(): void }) {
    const [baseline] = useState<Config>(() => structuredClone(initial || createProtocolConnection())), [draft, setDraft] = useState(baseline), [error, setError] = useState(''), [discard, setDiscard] = useState(false);
    useSyncExternalStore(session.subscribe, session.getSnapshot);
    const update = (patch: Config) => { setDraft(current => ({ ...current, ...patch })); setError(''); }, tags = (Array.isArray(draft.tags) ? draft.tags : []).map(asRecord), variables = session.availableVariables();
    const tag = (index: number, patch: Config) => update({ tags: tags.map((row, i) => index === i ? { ...row, ...patch } : row) });
    const close = () => { if (JSON.stringify(draft) === JSON.stringify(baseline)) onClose(); else setDiscard(true); };
    const text = (key: string, label: string, placeholder = '') => <FieldRow label={label}><Input aria-label={label} value={String(draft[key] ?? '')} placeholder={placeholder} onChange={event => update({ [key]: event.target.value })} /></FieldRow>;
    const numeric = (key: string, label: string) => <FieldRow label={label}><NumericField aria-label={label} value={Number(draft[key] ?? 0)} min={0} onValueCommit={value => update({ [key]: value ?? 0 })} /></FieldRow>;
    const save = () => { try { session.execute({ type: 'update_data_source_config', expectedConfig, config: saveProtocolConnection(asRecord(expectedConfig), draft) }); onClose(); } catch (reason) { setError(reason instanceof Error ? reason.message : '保存连接失败'); } };
    return <><Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={initial ? '编辑工业连接' : '新增工业连接'} description="配置协议与点位映射；当前测试和采样使用本地模拟数据。" className="w3dr-protocol-form"><div className="w3dr-protocol-form-body">
        {text('name', '连接名称')}<FieldRow label="协议类型"><Select label="工业连接协议" value={String(draft.protocol)} options={protocolOptions.some(option => option.value === draft.protocol) ? protocolOptions : [...protocolOptions, { value: String(draft.protocol), label: String(draft.protocol) + '（未接入）' }]} onValueChange={protocol => update({ protocol })} /></FieldRow>
        {text('endpoint', '连接地址 / 网关入口', placeholders[String(draft.protocol)])}<FieldRow label="启用连接"><Checkbox aria-label="启用工业连接" checked={draft.enabled !== false} onCheckedChange={enabled => update({ enabled: enabled === true })} /></FieldRow>
        <div className="w3dr-protocol-form-grid">{numeric('pollingMs', '轮询间隔 ms')}{numeric('timeoutMs', '连接超时 ms')}{numeric('retryMs', '重试间隔 ms')}</div>
        {draft.protocol === 'opcua' && <FieldRow label="安全模式"><Select label="OPC UA 安全模式" value={String(draft.securityMode || 'none')} options={['none', 'sign', 'sign-encrypt'].map(value => ({ value, label: value }))} onValueChange={securityMode => update({ securityMode })} /></FieldRow>}
        {draft.protocol === 'modbus-tcp' && numeric('unitId', 'Unit ID')}{draft.protocol === 'siemens-s7' && <div className="w3dr-protocol-form-grid">{numeric('rack', 'Rack')}{numeric('slot', 'Slot')}</div>}
        {draft.protocol === 'edge-gateway' && text('gatewayPath', '网关路径', '/api/protocol/read')}{text('topicPrefix', 'Topic 前缀')}
        <FieldRow label="连接说明"><Textarea aria-label="工业连接说明" rows={2} value={String(draft.description || '')} onChange={event => update({ description: event.target.value })} /></FieldRow>
        <h4>点位映射</h4>{tags.map((row, index) => <section key={String(row.id || index)} className="w3dr-protocol-tag"><header><strong>点位 {index + 1}</strong><Button size="sm" disabled={tags.length === 1} aria-label={'删除点位 ' + (index + 1)} onClick={() => update({ tags: tags.filter((_, i) => i !== index) })}>删除点位</Button></header>
            <FieldRow label="点位名称"><Input aria-label={'点位名称 ' + (index + 1)} value={String(row.name || '')} onChange={event => tag(index, { name: event.target.value })} /></FieldRow>
            <FieldRow label="点位地址"><Input aria-label={'点位地址 ' + (index + 1)} value={String(row.address || '')} onChange={event => tag(index, { address: event.target.value })} /></FieldRow>
            <FieldRow label="数据类型"><Select label={'点位数据类型 ' + (index + 1)} value={String(row.dataType || 'number')} options={types.some(type => type.value === row.dataType) ? types : [...types, { value: String(row.dataType), label: String(row.dataType) + '（保留）' }]} onValueChange={dataType => tag(index, { dataType })} /></FieldRow>
            <FieldRow label="绑定变量"><Select label={'点位绑定变量 ' + (index + 1)} value={row.variableName ? 'variable:' + String(row.variableName) : 'none'} options={[{ value: 'none', label: '不绑定变量' }, ...variables.map(variable => ({ value: 'variable:' + variable.name, label: `${variable.name}（${variable.type}${variable.bindingScope === 'page' ? '，页面变量' : ''}）` })), ...(row.variableName && !variables.some(variable => variable.name === row.variableName) ? [{ value: 'variable:' + String(row.variableName), label: String(row.variableName) + '（未找到）' }] : [])]} onValueChange={value => tag(index, { variableName: value === 'none' ? '' : value.slice(9) })} /></FieldRow>
            <FieldRow label="采样周期 ms"><NumericField aria-label={'点位采样周期 ' + (index + 1)} min={0} value={Number(row.samplingMs ?? 1000)} onValueCommit={value => tag(index, { samplingMs: value ?? 0 })} /></FieldRow>
            <details><summary>高级配置：自定义转换脚本</summary><Textarea aria-label={'点位转换脚本 ' + (index + 1)} rows={3} value={String(row.transform ?? 'return value;')} onChange={event => tag(index, { transform: event.target.value })} /></details>
        </section>)}<Button size="sm" onClick={() => update({ tags: [...tags, createProtocolPoint(tags.length)] })}>新增点位</Button>
    </div>{error && <p role="alert" className="w3dr-error">{error}</p>}<div className="w3dr-dialog-actions"><Button onClick={close}>取消连接编辑</Button><Button variant="primary" onClick={save}>保存工业连接</Button></div></DialogContent></Dialog>
        <Dialog open={discard} onOpenChange={setDiscard}><DialogContent title="放弃工业连接修改" description="当前未保存的连接配置将被丢弃。"><div className="w3dr-dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑连接</Button><Button variant="danger" onClick={onClose}>放弃连接修改</Button></div></DialogContent></Dialog></>;
}
