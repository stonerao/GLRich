import { useEffect, useRef, useState } from 'react';
import type { ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import type { Project } from '../../../api/projects';
import { copyWithDataSources } from '../data/copy-bindings';
import { saveCopiedComponents } from './copy-components';
import { createPageOperation, type PageOperation } from './operation';
import { buildPageTree, pageOptions } from './tree';

export function CopyComponentsDialog({ project, pageUid, session, editingSession, ids, disabled, close, onBusy, onCopied, restoreFocus }: {
    project: Project; pageUid: string; session: ScreenSession; editingSession: ScreenSession; ids: readonly string[]; disabled: boolean;
    close: () => void; onBusy: (busy: boolean) => void; onCopied: (page: Awaited<ReturnType<typeof saveCopiedComponents>>) => void;
    restoreFocus?: () => void;
}) {
    const [target, setTarget] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState('');
    const operation = useRef<PageOperation | null>(null);
    useEffect(() => () => {
        if (operation.current) { operation.current.abort(); onBusy(false); }
    }, [session, onBusy]);
    const options = pageOptions(buildPageTree(project.pageFolders || [], project.pages || [], ''), pageUid);
    const selected = (project.pages || []).find(page => page.pageUid === target && target !== pageUid);
    const submit = async () => {
        if (!selected || disabled || operation.current) return;
        const op = createPageOperation(); operation.current = op;
        setBusy(true); onBusy(true); setError('');
        let owner: ReturnType<ScreenSession['lockForPageOperation']> | undefined;
        try {
            owner = session.lockForPageOperation();
            await op.run(owner.waitForSave);
            const snapshot = editingSession.getSnapshot();
            const clipboard = copyWithDataSources(snapshot.document, ids, editingSession.copy);
            if (!clipboard.components.length) throw Error('选中的组件已不存在，请重新选择');
            const updated = await saveCopiedComponents(op, project, selected.pageUid, snapshot.draftRevision, snapshot.document, clipboard);
            session.adoptRevision(updated.draftRevision);
            onCopied(updated);
            close();
        } catch (reason) {
            if (!op.signal.aborted) setError(reason instanceof Error ? reason.message : '复制组件失败');
        } finally {
            owner?.release();
            operation.current = null;
            if (!op.signal.aborted) { setBusy(false); onBusy(false); }
        }
    };
    return <Dialog open onOpenChange={open => { if (!open && !busy) close(); }}><DialogContent title="复制到其他页面"
        onCloseAutoFocus={event => { if (restoreFocus) { event.preventDefault(); restoreFocus(); } }}
        description={options.length ? '复制选中的组件及其关联数据配置到当前工程的目标页面。' : '当前工程没有其他页面。'}>
        {options.length > 0 && <FieldRow label="目标页面"><Select label="目标页面" placeholder="请选择目标页面" options={options} value={target} disabled={busy}
            onValueChange={value => { setTarget(value); setError(''); }} /></FieldRow>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="screen-layer-dialog-actions"><Button variant="ghost" disabled={busy} onClick={close}>取消</Button>
            <Button disabled={!selected || busy || disabled} onClick={() => { void submit(); }}>{busy ? '正在复制…' : '复制'}</Button></div>
    </DialogContent></Dialog>;
}
