import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Upload } from 'lucide-react';
import { walkComponents, type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { appendPageComponents, conflictingComponentIds, readPageImport, replacePageDocument } from './model';

interface PendingImport {
    name: string;
    document: ScreenDocument;
    complete: boolean;
    baseline: ScreenDocument;
    actor: string | null;
    session: ScreenSession;
}

export function ImportPage({ session, disabled, onImported, onError, prepareInput }: {
    session: ScreenSession;
    disabled: boolean;
    onImported: (message: string) => void;
    onError: (message: string) => void;
    prepareInput?: () => void;
}) {
    const input = useRef<HTMLInputElement>(null), sequence = useRef(0);
    const [pending, setPending] = useState<PendingImport | null>(null), [error, setError] = useState('');
    useEffect(() => () => { sequence.current++; }, [session]);
    const read = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
        if (!file) return;
        const current = ++sequence.current, baseline = session.getSnapshot().document, actor = readToken();
        setError(''); onError('');
        try {
            const { document, complete } = readPageImport(await file.text());
            if (sequence.current !== current) return;
            setPending({ name: file.name, document, complete, baseline, actor, session });
        } catch (reason) {
            if (sequence.current === current) onError(reason instanceof Error ? reason.message : '读取页面文件失败');
        }
    };
    const apply = (mode: 'append' | 'replace') => {
        if (!pending) return;
        try {
            prepareInput?.();
            if (pending.session !== session || pending.actor !== readToken() || pending.baseline !== session.getSnapshot().document)
                throw new Error('页面或登录状态已变化，请重新选择导入文件');
            session.execute({ label: mode === 'append' ? '导入页面组件' : '覆盖导入页面' }, document => {
                if (mode === 'append') return appendPageComponents(document, pending.document, () => crypto.randomUUID());
                replacePageDocument(document, pending.document);
                return [];
            });
            setPending(null); setError('');
            onImported(mode === 'append' ? '页面组件已追加，可撤销。' : '页面已覆盖，可撤销。');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '导入页面失败'); }
    };
    const conflicts = pending ? conflictingComponentIds(pending.document, pending.baseline).length : 0;
    const count = pending ? [...walkComponents(pending.document.componentList)].length : 0;
    return <>
        <input ref={input} type="file" accept=".json,.txt,application/json,text/plain" hidden onChange={event => { void read(event); }} />
        <Button disabled={disabled} onClick={() => { try { prepareInput?.(); input.current?.click(); } catch (reason) { onError(reason instanceof Error ? reason.message : '导入前检查失败'); } }}><Upload size={15} />导入页面</Button>
        <Dialog open={Boolean(pending)} onOpenChange={open => { if (!open) { setPending(null); setError(''); } }}>
            <DialogContent title="导入页面" description="选择如何使用页面文件。两种操作都可以通过撤销恢复。">
                <p>文件：{pending?.name} · {count} 个组件</p>
                <p>追加组件：保留当前画布、变量、分辨率档案和公共接口配置；导入组件将使用当前页面的配置。</p>
                <p>覆盖页面：使用文件中的组件和页面配置，保留当前工程与页面身份。</p>
                <p className="muted">导入应用于母版，完成后将显示母版。</p>
                {pending && !pending.complete && <p className="muted">文件不包含完整的画布和公共接口配置，仅可追加组件。</p>}
                {conflicts > 0 && <p className="muted">追加时有 {conflicts} 个组件 ID 冲突，将重新生成并调整已支持的组件引用；请检查手写脚本和自定义引用。</p>}
                {error && <p role="alert" className="form-error">{error}</p>}
                <div className="dialog-actions"><Button onClick={() => { setPending(null); setError(''); }}>取消</Button>
                    <Button disabled={disabled} onClick={() => apply('append')}>追加组件</Button>
                    <Button variant="primary" disabled={disabled || !pending?.complete} onClick={() => apply('replace')}>覆盖页面</Button></div>
            </DialogContent>
        </Dialog>
    </>;
}
