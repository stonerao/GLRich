import { useRef, useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Input } from '@w3d/ui';
import { type DataRecord, type ProjectDataSource } from '@w3d/screen-core';
import type { ProjectSourceChange } from '../../../../api/projects';
import { HttpFields, PollingFields } from '../Fields';
import { focusInvalidParameter } from '../parameters/Table';
import type { RequestVariable } from '../RequestVariables';
import type { SourceEntry } from './inventory';

export function SourceEditor({ entry, variables, save, close }: { entry?: SourceEntry; variables: RequestVariable[];
    save: (change: ProjectSourceChange) => Promise<void>; close: () => void }) {
    const [source, setSource] = useState<ProjectDataSource>(() => entry?.source ?? { id: crypto.randomUUID(), name: entry?.name || '',
        request: entry?.http ?? { requestDataType: 1, requestHttpType: 'get', requestUrl: '', requestHttpDefaults: {}, requestInterval: 0 } });
    const promoting = entry !== undefined && !entry.source, uses = promoting ? entry.uses : [];
    const [selected, select] = useState(() => new Set(uses));
    const [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const fields = useRef<HTMLDivElement>(null);
    const change = (patch: DataRecord) => setSource(previous => ({ ...previous, request: { ...previous.request, ...patch } }));
    const submit = async () => {
        if (busy) return;
        if (focusInvalidParameter(fields.current)) { setError('请补全请求参数的名称和值'); return; }
        if (!source.name.trim() || !String(source.request.requestUrl || '').trim()) { setError('请填写接口名称和地址'); return; }
        setError(''); setBusy(true);
        try { await save({ source: { ...source, name: source.name.trim() }, bindings: [...selected].map(({ pageUid, componentId }) => ({ pageUid, componentId })) }); close(); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '保存项目接口失败'); setBusy(false); }
    };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}><DialogContent className="screen-request-dialog" title={promoting ? '提升为项目接口' : entry ? '编辑项目接口' : '新建项目接口'}>
        <div className="screen-request-body" ref={fields}><fieldset className="screen-project-source-fields" disabled={busy}>
            <FieldRow label="接口名称"><Input aria-label="接口名称" maxLength={100} value={source.name} onChange={event => setSource({ ...source, name: event.target.value })} /></FieldRow>
            <HttpFields request={source.request} change={change} variables={variables} /><PollingFields value={source.request} global change={change} />
            {uses.length > 0 && <section><h3>一起改绑的组件</h3>{uses.map(use => <label key={JSON.stringify([use.pageUid, use.componentId])} className="screen-project-source-use">
                <Checkbox checked={selected.has(use)} onCheckedChange={checked => select(previous => { const next = new Set(previous); if (checked) next.add(use); else next.delete(use); return next; })} />{use.pageName} / {use.componentName}
            </label>)}</section>}
        </fieldset></div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="dialog-actions"><Button disabled={busy} onClick={close}>取消</Button><Button variant="primary" disabled={busy} onClick={() => { void submit(); }}>保存项目接口</Button></div>
    </DialogContent></Dialog>;
}
