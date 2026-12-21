import { useEffect, useState } from 'react';
import { Button, FieldRow, Input, Spinner, Switch, Textarea } from '@w3d/ui';
import type { FileSource } from '../../../../api/data-access';
import { updateFileSource } from '../../../../api/file-sources';
import { useAction } from '../../useResource';
import { fileAccountRequest } from './session';

export function FileInfo({ source, actor, writable, changed, guard }: { source: FileSource; actor: string; writable: boolean; changed: () => void; guard: (dirty: boolean, busy: boolean) => void }) {
    const [name, setName] = useState(source.sourceName), [remark, setRemark] = useState(source.remark || ''), [enabled, setEnabled] = useState(source.status === 1), [saved, setSaved] = useState(false), action = useAction(), dirty = name !== source.sourceName || remark !== (source.remark || '') || enabled !== (source.status === 1);
    useEffect(() => { guard(dirty && !saved, action.busy); return () => guard(false, false); }, [dirty, saved, action.busy, guard]);
    useEffect(() => { if (saved && !action.busy) changed(); }, [saved, action.busy, changed]);
    const submit = () => {
        const data = {
            ...(name !== source.sourceName ? { sourceName: name.trim() } : {}),
            ...(remark !== (source.remark || '') ? { remark } : {}),
            ...(enabled !== (source.status === 1) ? { status: enabled ? 1 : 0 } : {})
        };
        void action.run(() => fileAccountRequest(actor, () => updateFileSource(source.id, data)), () => setSaved(true));
    };
    return <section className="access-section"><h2>来源信息</h2><div className="access-form-grid"><FieldRow label="来源名称"><Input aria-label="文件来源名称" value={name} maxLength={100} disabled={!writable || action.busy} onChange={event => setName(event.target.value)} /></FieldRow><FieldRow label="启用来源"><Switch aria-label="启用文件来源" checked={enabled} disabled={!writable || action.busy} onCheckedChange={setEnabled} /></FieldRow></div><FieldRow label="备注"><Textarea aria-label="文件来源备注" value={remark} disabled={!writable || action.busy} onChange={event => setRemark(event.target.value)} /></FieldRow>
        {action.error && <p className="form-error" role="alert">{action.error}</p>}{writable && <div className="dialog-actions"><Button variant="primary" disabled={!dirty || !name.trim() || action.busy || saved} onClick={submit}>{action.busy && <Spinner />}保存来源信息</Button></div>}
    </section>;
}
