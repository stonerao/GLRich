import { useEffect, useRef, useState } from 'react';
import { FileText, Sparkles, X } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Textarea } from '@w3d/ui';
import { DATA_DRAFT_MAX_TEXT_LENGTH } from '@w3d/contracts/schemas';
import type { DataDraftRequest, DataDraftResult } from '@w3d/contracts/schemas';
import { readToken } from '../../../api/client';
import { generateDataDraft } from './api';
import { addDraftAttachments, pastedDraftFiles, readDraftInput, type DraftAttachment } from './attachments';
import './styles.css';

export interface DraftReview<T> {
    patch: T;
    summary: string[];
    code?: string;
}

const placeholders: Record<DataDraftRequest['mode'], string> = {
    http: '可粘贴已移除访问凭据的接口资料。',
    table: '例如：使用设备表，输出设备名称、分类、在线状态，并添加中文字段名。',
    sql: '例如：按分类统计在线设备数量，站房作为可选参数。',
    graph: '例如：以设备表为事实表，按分类编号关联分类表，统计各分类的设备数。',
    pipeline: '例如：用设备列表的接口文档和当前站房表，按楼栋编号关联，输出在线设备。',
};

export function DataDraftButton<T>({ mode, disabled, identity, context, prepare, apply }: {
    mode: DataDraftRequest['mode']; disabled?: boolean; identity: string;
    context?: (signal: AbortSignal, input: string) => Promise<DataDraftRequest['context']>;
    prepare: (result: Exclude<DataDraftResult, { kind: 'question' }>, signal: AbortSignal, context: DataDraftRequest['context']) => DraftReview<T> | Promise<DraftReview<T>>;
    apply: (patch: T) => void;
}) {
    const [open, setOpen] = useState(false);
    return <>
        <Button size="sm" disabled={disabled} onClick={() => setOpen(true)}><Sparkles size={14} />AI 生成草稿</Button>
        {open && !disabled && <DataDraftDialog key={identity} mode={mode} context={context} prepare={prepare} apply={apply} close={() => setOpen(false)} />}
    </>;
}

function DataDraftDialog<T>({ mode, context, prepare, apply, close }: {
    mode: DataDraftRequest['mode']; context?: (signal: AbortSignal, input: string) => Promise<DataDraftRequest['context']>;
    prepare: (result: Exclude<DataDraftResult, { kind: 'question' }>, signal: AbortSignal, context: DataDraftRequest['context']) => DraftReview<T> | Promise<DraftReview<T>>;
    apply: (patch: T) => void; close: () => void;
}) {
    const [input, setInput] = useState(''), [error, setError] = useState(''), [question, setQuestion] = useState('');
    const [review, setReview] = useState<DraftReview<T> | null>(null), [busy, setBusy] = useState(false);
    const [attachments, setAttachments] = useState<DraftAttachment[]>([]);
    const [actor] = useState(readToken);
    const controller = useRef<AbortController | null>(null), previews = useRef(new Set<string>());
    const inputRef = useRef<HTMLTextAreaElement>(null);
    useEffect(() => {
        const urls = previews.current;
        return () => {
            controller.current?.abort();
            urls.forEach(url => URL.revokeObjectURL(url));
            urls.clear();
        };
    }, []);
    const checkActor = () => { if (actor !== readToken()) throw Error('登录状态已变化，请重新打开 AI 草稿'); };
    const resetResult = () => { setReview(null); setQuestion(''); setError(''); };
    const removeAttachment = ({ id, preview }: DraftAttachment) => {
        if (preview) { URL.revokeObjectURL(preview); previews.current.delete(preview); }
        setAttachments(items => items.filter(item => item.id !== id));
        resetResult();
        inputRef.current?.focus();
    };
    const generate = async () => {
        const request = new AbortController();
        controller.current = request;
        setBusy(true); resetResult();
        try {
            checkActor();
            const draftInput = await readDraftInput(input, attachments);
            request.signal.throwIfAborted();
            checkActor();
            const metadata = await context?.(request.signal, draftInput.input);
            checkActor();
            const result = await generateDataDraft({ mode, ...draftInput, context: metadata }, request.signal);
            checkActor();
            if (request.signal.aborted) return;
            if (result.kind === 'question') { setQuestion(result.question); return; }
            const draft = await prepare(result, request.signal, metadata);
            checkActor();
            if (!request.signal.aborted) setReview(draft);
        } catch (reason) {
            if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : '无法生成草稿');
        } finally {
            if (!request.signal.aborted) setBusy(false);
        }
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title="AI 生成草稿" className="data-draft-dialog" onOpenAutoFocus={event => { event.preventDefault(); inputRef.current?.focus(); }}>
            <div className="data-draft-composer">
                {attachments.length > 0 && <ul className="data-draft-attachments" aria-label="已粘贴的附件">
                    {attachments.map(item => <li key={item.id}>
                        {item.preview ? <img src={item.preview} alt="" /> : <FileText size={16} aria-hidden="true" />}
                        <span title={item.file.name}>{item.file.name}</span>
                        <IconButton label={'移除附件 ' + item.file.name} variant="ghost" size="sm" disabled={busy} onClick={() => removeAttachment(item)}><X size={14} /></IconButton>
                    </li>)}
                </ul>}
                <Textarea ref={inputRef} aria-label="输入需求或粘贴文件和图片" value={input} placeholder={'输入需求，或粘贴文件和图片\n' + placeholders[mode]} disabled={busy} rows={4} maxLength={DATA_DRAFT_MAX_TEXT_LENGTH}
                    onChange={event => { setInput(event.target.value); resetResult(); }} onPaste={event => {
                        const files = pastedDraftFiles(event.clipboardData);
                        if (!files.length) return;
                        event.preventDefault();
                        const next = addDraftAttachments(attachments, files);
                        next.attachments.forEach(item => { if (item.preview) previews.current.add(item.preview); });
                        setAttachments(next.attachments);
                        resetResult();
                        setError(next.error);
                    }} />
            </div>
            {busy && <p role="status">正在生成草稿…</p>}
            {question && <p role="status">{question} 请在上方补充后重新生成。</p>}
            {error && <p role="alert" className="form-error">{error}</p>}
            {review && <section className="model-editor-section" aria-label="AI 草稿预览">
                <h2>草稿预览</h2><ul>{review.summary.map((line, index) => <li key={index}>{line}</li>)}</ul>
                {review.code && <Textarea aria-label="生成的配置详情" className="access-json" readOnly rows={7} value={review.code} />}
            </section>}
            <div className="dialog-actions">
                <Button variant="ghost" onClick={close}>取消</Button>
                <Button disabled={busy || (!input.trim() && !attachments.length)} variant={review ? 'secondary' : 'primary'} onClick={() => void generate()}>{review ? '重新生成' : '生成草稿'}</Button>
                {review && <Button variant="primary" onClick={() => {
                    try { checkActor(); apply(review.patch); close(); }
                    catch (reason) { setError(reason instanceof Error ? reason.message : '无法应用草稿'); }
                }}>应用到草稿</Button>}
            </div>
        </DialogContent>
    </Dialog>;
}
