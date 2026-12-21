import { useEffect, useRef, useState } from 'react';
import type { ScreenComponent, ScreenSession } from '@w3d/screen-core';
import { Button, Checkbox, Dialog, DialogContent, FieldRow, Select } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { CodeEditor } from '../../../../shared/code-editor';
import { useComponentPreview } from '../provider';
import { sourceMode } from '../request';
import { acceptsDatasetFile, commitDataset, datasetText, parseDatasetText } from './model';
import { useStagedDraftRegistration } from '../../plan/points/navigation';
import { datasetFields } from '../../ai-settings/fields';
import { useSettingsAI } from '../../ai-settings/useSettingsAI';

function DatasetEditor({ component, session, runtime, close }: { component: ScreenComponent; session: ScreenSession; runtime: ReturnType<typeof useComponentPreview>; close: () => void }) {
    const [base] = useState(() => ({ component, session, token: readToken() }));
    const html = component.chartConfig?.chartKey === 'VHtmlCommon' || (component.key || component.chartConfig?.key) === 'HtmlCommon';
    const [format, setFormat] = useState(html ? 'html' : 'json'), [text, setText] = useState(() => datasetText(component.option.dataset, html));
    const [allowTypeChange, setAllowTypeChange] = useState(false), [toStatic, setToStatic] = useState(false), [keepModelFields, setKeepModelFields] = useState(false), [error, setError] = useState(''), [reading, setReading] = useState(false);
    const [capturedModelResult, setCapturedModelResult] = useState(false);
    const markDraftInput = useStagedDraftRegistration(text !== datasetText(base.component.option.dataset, html) || toStatic || allowTypeChange || reading, close);
    const file = useRef<HTMLInputElement>(null), sequence = useRef(0), owner = useRef({ session, id: component.id }); owner.current = { session, id: component.id };
    useEffect(() => () => { sequence.current++; }, [session, component.id]);
    const changeText = (value: string) => { sequence.current++; setReading(false); setText(value); setAllowTypeChange(false); setCapturedModelResult(false); setError(''); };
    const fill = (value: unknown, keepFields = false) => {
        const useHtml = html && typeof value === 'string'; setFormat(useHtml ? 'html' : 'json'); changeText(datasetText(value, useHtml)); setKeepModelFields(keepFields);
        setCapturedModelResult(keepFields);
    };
    let dataset: unknown, valid = true;
    try { dataset = parseDatasetText(text, format === 'html'); } catch { valid = false; }
    const typeChanged = valid && typeof dataset !== typeof base.component.option.dataset;
    const ai = useSettingsAI({ component, session, area: sourceMode(component.request) === 0 || toStatic ? '静态数据内容' : '静态后备数据',
        draft: { dataset }, update: draft => changeText(datasetText(draft.dataset, false)), fields: draft => datasetFields(draft, ['dataset']),
        blockedReason: html ? 'HTML 内容请使用现有代码编辑器。' : reading || !valid ? '请等待导入完成并修正当前 JSON。' : undefined });
    const apply = () => {
        try {
            if (reading) throw Error('正在读取数据文件');
            if (session !== base.session || readToken() !== base.token) throw Error('编辑身份已变化，请重新打开编辑器');
            commitDataset({ session, base: base.component, value: parseDatasetText(text, format === 'html'), allowTypeChange, toStatic, keepModelFields, capturedModelResult }); close();
        } catch (reason) { setError(reason instanceof Error ? reason.message : '数据内容应用失败'); }
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="组件数据内容" headerActions={ai.action} onInputCapture={markDraftInput} description={String(component.chartConfig?.title || component.key || '组件') + ' · 编辑后确认，可整体撤销。'} className="screen-request-dialog">
        {ai.panel}
        <div className="screen-request-body">
            <div className="screen-dataset-actions"><Button variant="secondary" disabled={reading} onClick={() => file.current?.click()}>导入 JSON / TXT</Button>
                <Button variant="secondary" onClick={() => {
                    try {
                        const value = parseDatasetText(text, format === 'html'), url = URL.createObjectURL(new Blob([datasetText(value)], { type: 'application/json' }));
                        const link = document.createElement('a'); link.href = url; link.download = 'component-data.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); setError('');
                    } catch (reason) { setError(reason instanceof Error ? reason.message : '数据下载失败'); }
                }}>下载当前内容</Button>
                {runtime.remote && <Button variant="secondary" disabled={!runtime.available} onClick={() => fill(runtime.component.option.dataset, sourceMode(component.request) === 3)}>使用运行结果</Button>}
            </div>
            <input ref={file} type="file" hidden accept=".json,.txt,application/json,text/plain" aria-label="导入组件数据文件" onChange={event => {
                const selected = event.target.files?.[0]; event.target.value = ''; if (!selected) return;
                const run = ++sequence.current, account = readToken(), target = owner.current;
                const current = () => sequence.current === run && owner.current.session === target.session && owner.current.id === target.id && readToken() === account;
                if (!acceptsDatasetFile(selected)) { setReading(false); setError('请选择 JSON 或 TXT 数据文件'); return; }
                setReading(true); setError('');
                void selected.text().then(content => { if (current()) fill(parseDatasetText(content)); }).catch(reason => { if (current()) setError(reason instanceof Error ? reason.message : '数据文件读取失败'); }).finally(() => { if (current()) setReading(false); });
            }} />
            {reading && <p role="status">正在读取数据文件…</p>}
            {html && <FieldRow label="编辑格式"><Select label="数据编辑格式" value={format} options={[{ value: 'html', label: 'HTML 文本' }, { value: 'json', label: 'JSON 数据' }]} onValueChange={value => {
                try { const parsed = parseDatasetText(text, format === 'html'); setFormat(value); changeText(datasetText(parsed, value === 'html')); }
                catch (reason) { setError(reason instanceof Error ? reason.message : '数据格式无效'); }
            }} /></FieldRow>}
            <CodeEditor label="组件数据内容编辑器" language={format} height={420} value={text} onChange={changeText} />
            <p className="muted">{format === 'html' ? '直接编辑 HTML 文本。' : '使用 JSON 值。留空会清空数据字段。'}</p>
            {typeChanged && <label className="screen-dataset-option"><Checkbox checked={allowTypeChange} onCheckedChange={value => setAllowTypeChange(value === true)} />确认变更数据类型</label>}
            {sourceMode(component.request) !== 0 && <><p className="muted">编辑内容保存为组件模板。选择下项后采用静态数据。</p><label className="screen-dataset-option"><Checkbox checked={toStatic} onCheckedChange={value => setToStatic(value === true)} />切换为静态数据</label>
                {toStatic && sourceMode(component.request) === 3 && <><label className="screen-dataset-option"><Checkbox checked={keepModelFields} onCheckedChange={value => setKeepModelFields(value === true)} />静态数据沿用模型字段映射</label><p className="muted">保存当前模型结果时可沿用映射；使用独立静态数据时可取消，切回模型后仍能恢复原配置。</p></>}</>}
        </div>
        {error && <p role="alert" className="form-error">{error}</p>}
        <div className="screen-request-actions"><Button variant="secondary" onClick={close}>取消</Button><Button disabled={reading} onClick={apply}>确认数据内容</Button></div>
    </DialogContent></Dialog>;
}

export function DatasetSettings({ component, session, disabled }: { component: ScreenComponent; session: ScreenSession; disabled?: boolean }) {
    const [open, setOpen] = useState(false), runtime = useComponentPreview(component);
    return <><Button variant="secondary" disabled={disabled} onClick={() => setOpen(true)}>数据内容</Button>{open && <DatasetEditor key={component.id} component={component} session={session} runtime={runtime} close={() => setOpen(false)} />}</>;
}
