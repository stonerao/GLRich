import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Code2, FileUp, RefreshCw } from 'lucide-react';
import { type ScreenDocument, type ScreenSession } from '@w3d/screen-core';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { CodeEditor, type CodeEditorHandle } from '../../../shared/code-editor';
import { readPageImport, replacePageDocument } from '../import/model';
import { useStagedDraftRegistration } from '../plan/points/navigation';
import './style.css';

interface SourceDraft {
    value: string;
    initial: string;
    baseline: ScreenDocument;
}

function currentDraft(session: ScreenSession): SourceDraft {
    const value = JSON.stringify(JSON.parse(session.serialize()), null, 2);
    return { value, initial: value, baseline: session.getSnapshot().document };
}

export function PageSourceEditor({ session, actor, disabled, initialOpen, prepareInput, onApplied, onError }: {
    session: ScreenSession;
    actor: string;
    disabled: boolean;
    initialOpen?: boolean;
    prepareInput: () => void;
    onApplied: (message: string) => void;
    onError: (message: string) => void;
}) {
    const [draft, setDraft] = useState<SourceDraft | null>(() => initialOpen ? currentDraft(session) : null);
    const [error, setError] = useState(''), [notice, setNotice] = useState('');
    const latest = useRef(draft), input = useRef<HTMLInputElement>(null), sequence = useRef(0);
    const editor = useRef<CodeEditorHandle>(null);
    const update = (next: SourceDraft | null) => { latest.current = next; setDraft(next); };
    const close = () => { sequence.current++; update(null); setError(''); setNotice(''); };
    useStagedDraftRegistration(() => Boolean(latest.current && latest.current.value !== latest.current.initial), close);
    useEffect(() => () => { sequence.current++; }, [session]);
    const discard = () => !latest.current || latest.current.value === latest.current.initial || window.confirm('JSON 中有尚未更新到画布的修改，确定放弃吗？');
    const loadCurrent = () => {
        try {
            if (readToken() !== actor) throw new Error('登录身份已变化，请重新打开页面');
            prepareInput();
            update(currentDraft(session)); setError(''); setNotice('');
        } catch (reason) {
            const message = reason instanceof Error ? reason.message : '打开页面 JSON 失败';
            if (latest.current) setError(message); else onError(message);
        }
    };
    const read = async (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.currentTarget.files?.[0]; event.currentTarget.value = '';
        const expected = latest.current;
        if (!file || !expected) return;
        const current = ++sequence.current;
        try {
            const value = await file.text();
            if (sequence.current !== current) return;
            if (latest.current !== expected) throw new Error('读取文件期间 JSON 已变化，请重新选择文件');
            update({ ...expected, value }); setError(''); setNotice('文件已载入编辑器，更新画布后才会生效。');
        } catch (reason) { if (sequence.current === current) setError(reason instanceof Error ? reason.message : '读取文件失败'); }
    };
    const apply = () => {
        const current = latest.current;
        if (!current) return;
        try {
            if (readToken() !== actor) throw new Error('登录身份已变化，请重新打开页面');
            const snapshot = session.getSnapshot();
            if (disabled || snapshot.saveState === 'saving' || snapshot.committing || snapshot.agentExecuting) throw new Error('页面正在处理其他操作，请稍后更新');
            prepareInput();
            if (current.baseline !== session.getSnapshot().document) throw new Error('画布内容已变化，请先备份 JSON，再重新载入当前画布');
            const { document, complete } = readPageImport(current.value);
            if (!complete) throw new Error('页面 JSON 需要包含完整的画布和公共接口配置');
            session.execute({ label: '编辑页面 JSON' }, target => {
                const hasId = Object.hasOwn(target, 'id'), id = target.id;
                replacePageDocument(target, document);
                if (hasId) target.id = id; else delete target.id;
                return [];
            });
            editor.current?.closeDiagnostic();
            update(currentDraft(session)); setError(''); setNotice('画布已更新，可撤销；可通过页面保存或自动保存写入服务器。');
            onApplied('页面 JSON 已更新画布，可撤销。');
        } catch (reason) { setError(reason instanceof Error ? reason.message : '更新画布失败'); }
    };
    return <>
        <Button disabled={disabled} onClick={loadCurrent}><Code2 size={15} />页面 JSON</Button>
        <Dialog open={Boolean(draft)} onOpenChange={open => { if (!open && discard()) close(); }}>
            <DialogContent title="页面在线编辑器" description="编辑母版的 JSON；更新画布后可撤销，保存页面后才会写入服务器。" className="screen-source-dialog"
                onKeyDownCapture={event => {
                    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); event.stopPropagation(); apply(); }
                }}>
                <div className="screen-source-actions">
                    <input ref={input} type="file" accept=".json,.txt,application/json,text/plain" hidden onChange={event => { void read(event); }} />
                    <Button onClick={() => { if (discard()) input.current?.click(); }}><FileUp size={15} />导入 JSON</Button>
                    <Button onClick={() => { if (discard()) loadCurrent(); }}><RefreshCw size={15} />重新载入画布</Button>
                    <span className="muted">Ctrl / ⌘ + S 更新画布</span>
                </div>
                <CodeEditor ref={editor} label="页面 JSON" language="json" value={draft?.value || ''} height="100%" editorOptions={{ lineNumbers: 'on', minimap: { enabled: true }, fontSize: 13 }}
                    onChange={value => { if (latest.current) { update({ ...latest.current, value }); setError(''); setNotice(''); } }} />
                {error && <p role="alert" className="form-error">{error}</p>}
                {notice && <p role="status" className="muted">{notice}</p>}
                <div className="dialog-actions"><Button onClick={() => { if (discard()) close(); }}>关闭</Button><Button variant="primary" disabled={disabled} onClick={apply}>更新画布</Button></div>
            </DialogContent>
        </Dialog>
    </>;
}
