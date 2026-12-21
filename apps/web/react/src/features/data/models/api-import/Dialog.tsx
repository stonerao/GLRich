import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from 'react';
import { Upload } from 'lucide-react';
import { Button, Dialog, DialogContent, FieldRow, Input, Select, Textarea } from '@w3d/ui';
import { documentLimit, looksLikeApiDocument, markdownExample, parseApiDocument } from './document';
import { buildApiImport, type ApiOperation, type ImportedApi } from './openapi';

type Props = { close: () => void } & (
    { apply: (result: ImportedApi, operation: ApiOperation) => void; replacing: boolean; renderRequest?: never; generateRequest?: never; initialBase?: never } |
    { renderRequest: (result: ImportedApi, operation: ApiOperation) => ReactNode;
        generateRequest: (input: string, signal: AbortSignal) => Promise<string>; initialBase?: string; apply?: never; replacing?: never }
);

export function ApiImportDialog({ close, apply, replacing, renderRequest, generateRequest, initialBase }: Props) {
    const [text, setText] = useState('');
    const [fromFile, setFromFile] = useState(false);
    const [operations, setOperations] = useState<ApiOperation[]>([]);
    const [index, setIndex] = useState(0);
    const [base, setBase] = useState('');
    const [path, setPath] = useState<string>();
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const reading = useRef(0);
    const parsedText = useRef('');
    const fileInput = useRef<HTMLInputElement>(null);
    const generation = useRef<AbortController | null>(null);
    const selected = operations[index];
    const isDocument = Boolean(renderRequest && (fromFile || looksLikeApiDocument(text)));
    const preview = useMemo(() => {
        if (!selected) return {};
        try { return { result: buildApiImport(selected, base, path) }; }
        catch (reason) { return { error: reason instanceof Error ? reason.message : '无法生成接口配置。' }; }
    }, [selected, base, path]);
    const parse = useCallback((content: string) => {
        parsedText.current = content;
        setError('');
        setPath(undefined);
        try {
            const items = parseApiDocument(content);
            setOperations(items);
            setIndex(0);
            setBase(items[0].baseUrl || initialBase || '');
        } catch (reason) {
            setOperations([]);
            setError(reason instanceof Error ? reason.message : '无法解析接口文档。');
        }
    }, [initialBase]);
    useEffect(() => {
        if (!isDocument || !text.trim() || text === parsedText.current) return;
        const timer = window.setTimeout(() => parse(text), 350);
        return () => window.clearTimeout(timer);
    }, [text, parse, isDocument]);
    useEffect(() => () => {
        ++reading.current;
        generation.current?.abort();
    }, []);
    const resetInput = (content: string, file: boolean) => {
        generation.current?.abort();
        parsedText.current = '';
        setBusy(false);
        setFromFile(file);
        setText(content);
        setOperations([]);
        setError('');
    };
    const load = async (file: File) => {
        const attempt = ++reading.current;
        if (renderRequest) resetInput('', true);
        try {
            if (file.size > documentLimit) throw Error('接口文档大小不能超过 1 MB。');
            const content = await file.text();
            if (attempt !== reading.current) return;
            setText(content);
            parse(content);
        } catch (reason) {
            if (attempt !== reading.current) return;
            setOperations([]);
            setError(reason instanceof Error ? reason.message : '无法读取接口文档。');
        }
    };
    const generate = async () => {
        if (!generateRequest) return;
        const request = new AbortController();
        generation.current = request;
        setBusy(true);
        setError('');
        setOperations([]);
        try {
            const document = await generateRequest(text.trim(), request.signal);
            if (!request.signal.aborted) parse(document);
        } catch (reason) {
            if (!request.signal.aborted) setError(reason instanceof Error ? reason.message : '无法生成接口配置。');
        } finally {
            if (generation.current === request) generation.current = null;
            if (!request.signal.aborted) setBusy(false);
        }
    };
    const fileChange = (event: ChangeEvent<HTMLInputElement>) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void load(file);
    };
    const inputLabel = renderRequest ? '输入提示词或粘贴接口文档' : '粘贴接口文档';
    return <Dialog open onOpenChange={open => { if (!open) close(); }}>
        <DialogContent title={renderRequest ? '导入接口配置' : '导入接口文档'} className={renderRequest ? 'screen-request-dialog' : 'access-wide-dialog'}
            description={renderRequest ? '输入提示词生成配置，或粘贴、上传 OpenAPI、Swagger、Markdown 文档。'
                : '选择或粘贴 OpenAPI、Swagger 或 Markdown 文档，解析后可预览并填入模型。'}>
            {renderRequest
                ? <input ref={fileInput} type="file" hidden accept=".json,.yaml,.yml,.md,.markdown,.txt" onChange={fileChange} />
                : <FieldRow label="接口文档">
                    <Input type="file" aria-label="选择接口文档" accept=".json,.yaml,.yml,.md,.txt" onChange={fileChange} />
                </FieldRow>}
            <Textarea className="access-json" aria-label={inputLabel} rows={7} spellCheck={false} value={text}
                placeholder={renderRequest ? '例如：使用 https://example.com/api/devices 的 GET 接口，查询参数 page 默认 1。' : '粘贴接口文档内容'}
                onChange={event => {
                    ++reading.current;
                    resetInput(event.target.value, false);
                }} />
            {renderRequest ? <div className="screen-request-actions">
                {!preview.result && <Button size="sm" variant="ghost" onClick={close}>取消</Button>}
                <Button size="sm" variant="secondary" onClick={() => fileInput.current?.click()}>
                    <Upload size={14} aria-hidden="true" />上传文档
                </Button>
                {!isDocument && <Button size="sm" variant="primary" disabled={busy || !text.trim()} onClick={() => void generate()}>
                    {busy ? '生成中…' : '生成接口配置'}
                </Button>}
            </div> : <div className="model-inline-actions">
                <Button size="sm" onClick={() => { ++reading.current; setText(markdownExample); parse(markdownExample); }}>载入 Markdown 示例</Button>
                <Button size="sm" disabled={!text.trim()} onClick={() => { ++reading.current; parse(text); }}>解析文档</Button>
            </div>}
            {selected && <section className="model-editor-section">
                {operations.length > 1 && <FieldRow label="接口">
                    <Select label="选择要导入的接口" value={String(index)} options={operations.map((operation, i) => ({
                        value: String(i), label: operation.method + ' ' + operation.path + (operation.title !== operation.path ? ' · ' + operation.title : ''),
                    }))} onValueChange={value => {
                        const next = Number(value);
                        setIndex(next);
                        setBase(operations[next].baseUrl || initialBase || '');
                        setPath(undefined);
                    }} />
                </FieldRow>}
                <FieldRow label="服务地址" hint="地址可包含基础路径，例如 https://example.com/v1。">
                    <Input aria-label="服务地址" value={base} onChange={event => setBase(event.target.value)} />
                </FieldRow>
                {preview.result && renderRequest && <div key={index}>{renderRequest(preview.result, selected)}</div>}
                {preview.result && !renderRequest && <>
                    <p><code>{preview.result.http.method} {preview.result.http.url}</code></p>
                    <FieldRow label="响应数据路径">
                        <Select label="选择导入的响应数据路径" value={'path:' + (preview.result.http.responsePath || '')}
                            options={preview.result.paths.map(path => ({ value: 'path:' + path, label: path || '完整响应' }))}
                            onValueChange={value => setPath(value.slice(5))} />
                    </FieldRow>
                    <p role="status">识别到 {preview.result.parameters.length} 个模型参数，{preview.result.fields.length} 个响应字段。</p>
                    {preview.result.fields.length > 0 && <ul className="access-column-picks" aria-label="待导入字段">
                        {preview.result.fields.map(field => <li key={field.fieldName}>{field.fieldName} <small>{field.dataType}</small></li>)}
                    </ul>}
                    {preview.result.warnings.map(warning => <p className="muted" key={warning}>{warning}</p>)}
                </>}
            </section>}
            {(error || preview.error) && <p className="form-error" role="alert">{error || preview.error}</p>}
            {!renderRequest && <div className="dialog-actions">
                {replacing && <span className="muted">应用后将更新当前草稿的请求、参数和识别到的字段。</span>}
                <Button variant="ghost" onClick={close}>取消</Button>
                <Button variant="primary" disabled={!selected || !preview.result} onClick={() => {
                    if (selected && preview.result) apply?.(preview.result, selected);
                }}>应用到模型</Button>
            </div>}
        </DialogContent>
    </Dialog>;
}
