import { useState } from 'react';
import { record, type DataRecord, type ScreenDocument } from '@w3d/screen-core';
import { Button, CommitTextField, Dialog, DialogContent, EmptyState, FieldRow } from '@w3d/ui';
import { FileText } from 'lucide-react';
import { PollingFields, RequestFields } from '../Fields';
import { changesRequestFieldLayout } from '../parameters/Table';
import { resolvePondRequest, sourceMode } from '../request';
import { httpDefaults } from '../http-defaults';
import type { RequestVariable } from '../RequestVariables';
import { PondList } from './List';
import { PondSummary } from './Summary';
import { PondDocumentDialog } from './ImportDialog';
import { pondItems, pondReferences } from './model';

export function PondManager({ config, change, document, variables, beforeSelect, selection, onSelect }: { config: DataRecord; change: (patch: DataRecord) => void; document: ScreenDocument; variables: RequestVariable[]; beforeSelect: () => boolean; selection?: string; onSelect?: (id: string) => void }) {
    const [local, setLocal] = useState(''), [removing, setRemoving] = useState<DataRecord | null>(null), [expanded, setExpanded] = useState('');
    const [importing, setImporting] = useState('');
    const selected = selection ?? local, setSelected = onSelect ?? setLocal;
    const items = pondItems(config), item = items.find(item => item.dataPondId === selected);
    const update = (patch: DataRecord) => change({ requestDataPond: items.map(item => item.dataPondId === selected ? { ...item, ...patch } : item) });
    let request = record(item?.dataPondRequestConfig);
    try { if (item) request = resolvePondRequest({ requestDataType: 2, requestDataPondId: selected }, config); } catch { /* 摘要显示错误，来源选择仍可修复旧配置。 */ }
    return <section className="screen-request-section"><h3>公共接口</h3><div className="screen-pond-layout">
        <PondList items={items} selected={selected} select={id => { if (beforeSelect()) setSelected(id); }} remove={item => { if (String(item.dataPondId) !== selected || beforeSelect()) setRemoving(item); }} create={() => {
            if (!beforeSelect()) return;
            const dataPondId = crypto.randomUUID();
            change({ requestDataPond: [{ dataPondId, dataPondName: '公共接口 ' + (items.length + 1), dataPondRequestConfig: { requestDataType: 1, requestHttpType: 'get', requestUrl: '' } }, ...items] }); setSelected(dataPondId); setExpanded(dataPondId);
        }} />
        <div>{item ? <>
            {sourceMode(request) === 1 && <Button size="sm" variant="secondary" onClick={() => { if (beforeSelect()) setImporting(selected); }}>
                <FileText size={14} aria-hidden="true" />导入接口配置
            </Button>}
            <PondSummary key={selected} item={item} global={config} /><details key={'edit-' + selected} open={expanded === selected || undefined}><summary>编辑接口内容</summary><div className="screen-request-section">
            <FieldRow label="接口名称"><CommitTextField label="公共接口名称" maxLength={16} value={item.dataPondName} onValueCommit={dataPondName => update({ dataPondName })} /></FieldRow>
            <RequestFields request={request} change={patch => { if (!changesRequestFieldLayout(request, patch) || beforeSelect()) update({ dataPondRequestConfig: { ...record(item.dataPondRequestConfig), ...patch } }); }} global={config} allowPond={false} variables={variables} />
            <PollingFields value={request} change={patch => update({ dataPondRequestConfig: { ...record(item.dataPondRequestConfig), ...patch } })} />
        </div></details></> : <EmptyState title="选择公共接口查看配置" description="修改在确认应用后生效，可整体撤销。" />}</div>
    </div>
        {item && importing && importing === selected && <PondDocumentDialog close={() => setImporting('')}
            initialBase={httpDefaults(request, config).origin} current={request} apply={(patch, operation) => {
                const name = String(item.dataPondName || '');
                const documentName = operation.title === operation.path ? '' : operation.title.slice(0, 16);
                update({ dataPondRequestConfig: { ...record(item.dataPondRequestConfig), ...patch },
                    ...((!name || /^公共接口 \d+$/.test(name)) && documentName ? { dataPondName: documentName } : {}) });
                setExpanded(selected);
                setImporting('');
            }} />}
        <Dialog open={Boolean(removing)} onOpenChange={open => { if (!open) setRemoving(null); }}><DialogContent title="移除公共接口" description={'确认应用后，将清理 ' + pondReferences(document, new Set([removing?.dataPondId])).length + ' 个组件引用，组件需要重新选择公共接口。'}>
            <div className="screen-request-actions"><Button variant="secondary" onClick={() => setRemoving(null)}>保留接口</Button><Button onClick={() => {
                change({ requestDataPond: items.filter(item => item !== removing) }); if (selected === removing?.dataPondId) setSelected(''); setRemoving(null);
            }}>移除并清理引用</Button></div>
        </DialogContent></Dialog>
    </section>;
}
