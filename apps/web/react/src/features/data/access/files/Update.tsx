import { useEffect, useState } from 'react';
import { Button, EmptyState, FieldRow, FormField, Input, Select, Spinner, Switch } from '@w3d/ui';
import { parseSourceFile, uploadSourceFile, type FileParseOptions, type FileSource, type FileTable, type ParsedSheet, type UploadedFile } from '../../../../api/data-access';
import { applyFileUpdate, previewFileUpdate, type FileUpdateInput, type FileUpdatePlan, type FileUpdateReceipt } from '../../../../api/file-sources';
import { useAction, useResource } from '../../useResource';
import { matchedSheets, UpdateMapping, type UpdateSheet } from './Mapping';
import { defaultFileParseOptions, ParseOptions, sourceFileAccept } from './ParseOptions';
import { fileAccountRequest } from './session';

function FileUpdateConfiguration({ source, actor, tables, uploaded, options, initial, action, changed, completed }: { source: FileSource; actor: string; tables: FileTable[]; uploaded: UploadedFile; options: FileParseOptions; initial: ParsedSheet[]; action: ReturnType<typeof useAction>; changed: () => void; completed: (receipt: FileUpdateReceipt) => void }) {
    const [sheets, setSheets] = useState<UpdateSheet[]>(() => matchedSheets(initial, tables)), [mode, setMode] = useState<'APPEND' | 'REPLACE'>('APPEND'), [backup, setBackup] = useState(true), [adapt, setAdapt] = useState(false), [preview, setPreview] = useState<{ key: string; plan: FileUpdatePlan } | null>(null), [receipt, setReceipt] = useState<FileUpdateReceipt | null>(null);
    const input: FileUpdateInput = { ...uploaded, expectedVersion: source.currentVersion, ...options, updateMode: mode, backupBeforeUpdate: backup, autoAdaptSchema: adapt, sheets: sheets.filter(sheet => sheet.included).map(sheet => ({ originalName: sheet.originalName, sheetIndex: sheet.sheetIndex, hasHeader: sheet.hasHeader, tableName: sheet.tableName, dropColumns: adapt ? sheet.dropColumns : [], changeColumnTypes: adapt ? sheet.changeColumnTypes.filter(name => sheet.columns.some(column => column.included && column.dbColumnName === name)) : [], columns: sheet.columns.filter(column => column.included).map(({ included: _included, ...column }) => column) })) }, key = JSON.stringify(input), current = preview?.key === key;
    return <><div className="access-form-grid"><FieldRow label="更新方式"><Select label="文件更新方式" value={mode} disabled={action.busy || Boolean(receipt)} options={[{ value: 'APPEND', label: '增量追加' }, { value: 'REPLACE', label: '覆盖所选工作表' }]} onValueChange={value => setMode(value as typeof mode)} /></FieldRow><FieldRow label="更新前备份"><Switch aria-label="更新前备份文件来源" checked={backup} disabled={action.busy || Boolean(receipt)} onCheckedChange={setBackup} /></FieldRow><FieldRow label="适配字段结构" hint="可添加字段、明确修改已有类型，或逐项选择删除；预检查后确认执行。"><Switch aria-label="文件更新适配字段结构" checked={adapt} disabled={action.busy || Boolean(receipt)} onCheckedChange={setAdapt} /></FieldRow></div>
        <p className="muted">{mode === 'APPEND' ? '有业务主键的工作表按主键去重；没有主键值的记录直接追加。' : '覆盖所选工作表的数据，未选工作表保留。未映射的已有字段在新记录中为空。'} 当前 v{source.currentVersion}，更新后原表名保持。</p>
        <UpdateMapping sheets={sheets} tables={tables} change={setSheets} adapt={adapt} disabled={action.busy || Boolean(receipt)} />
        {current && !receipt && <section className="file-update-review"><h3>更新预检查</h3>{preview.plan.sheets.map(sheet => <div key={sheet.tableName}><strong>{sheet.incomingSheet} → {sheet.sheetName}</strong><p>当前 {sheet.rowsBefore} 行，文件输入 {sheet.inputRows} 行{sheet.primaryKey && mode === 'APPEND' ? '；执行时按主键 ' + sheet.primaryKey + ' 去重' : ''}。</p>{sheet.addedFields.length > 0 && <p>新增字段：{sheet.addedFields.join('、')}</p>}{sheet.typeChanges.map(type => <p key={type.name}>类型变更：{type.name} · {type.before} → {type.after}</p>)}{sheet.removedFields.length > 0 && <p className="form-error">删除字段及其数据：{sheet.removedFields.join('、')}</p>}{sheet.clearsPrimaryKey && <p className="form-error">业务主键将清除，之后追加不再按该字段去重。</p>}{sheet.unmappedFields.length > 0 && <p>新记录置空字段：{sheet.unmappedFields.join('、')}</p>}</div>)}<p>{backup ? '将保留更新前所有工作表的数据备份。' : '本次不创建更新前数据备份。'} 类型转换不兼容或出现截断/溢出警告时，更新会失败，原来源保留。</p></section>}
        {receipt ? <section role="status" className="file-update-review"><h3>已更新到 v{receipt.versionNumber}</h3><p>{receipt.rowsBefore} → {receipt.rowsAfter} 行 · 导入 {receipt.rowsAdded} 行 · 跳过重复 {receipt.rowsDuplicated} 行 · {receipt.durationMs} ms</p><Button onClick={changed}>读取最新来源</Button></section> : <div className="dialog-actions"><Button disabled={action.busy || !input.sheets.length || input.sheets.some(sheet => !sheet.tableName || !sheet.columns.length)} onClick={() => { void action.run(() => fileAccountRequest(actor, () => previewFileUpdate(source.id, input)), plan => setPreview({ key, plan })); }}>{action.busy && <Spinner />}预检查更新</Button><Button variant={mode === 'REPLACE' ? 'danger' : 'primary'} disabled={action.busy || !current} onClick={() => { void action.run(() => fileAccountRequest(actor, () => applyFileUpdate(source.id, input)), result => { setReceipt(result); completed(result); }); }}>确认{mode === 'REPLACE' ? '覆盖所选工作表' : '追加数据'}</Button></div>}
    </>;
}
export function FileUpdate({ source, actor, tables, changed, guard }: { source: FileSource; actor: string; tables: FileTable[]; changed: (receipt?: FileUpdateReceipt) => void; guard: (dirty: boolean, busy: boolean) => void }) {
    const [uploaded, setUploaded] = useState<UploadedFile | null>(null), [options, setOptions] = useState(defaultFileParseOptions), [finished, setFinished] = useState<FileUpdateReceipt | null>(null), action = useAction();
    const [uploadProgress, setUploadProgress] = useState<number>();
    const parsed = useResource(JSON.stringify([uploaded?.fileId, options]), signal =>
        fileAccountRequest(actor, () => parseSourceFile(uploaded!, options, signal)), Boolean(uploaded));
    useEffect(() => { guard(Boolean(uploaded) && !finished, action.busy); return () => guard(false, false); }, [uploaded, action.busy, finished, guard]);
    useEffect(() => { if (finished && !action.busy) changed(finished); }, [finished, action.busy, changed]);
    const upload = (file: File) => {
        setUploadProgress(undefined);
        void action.run(() => fileAccountRequest(actor, () => uploadSourceFile(file, undefined, setUploadProgress)), value => {
            setUploaded(value);
            setOptions(defaultFileParseOptions(value.fileType));
        });
    };
    return <section className="access-section"><h2>更新文件数据</h2><p className="muted">支持 Excel、CSV、JSON、TXT（最大 100 MB），可跨格式更新已有工作表。</p><FormField label="选择更新文件">{props => <Input {...props} aria-label="选择更新文件" type="file" accept={sourceFileAccept} key={uploaded?.fileId || 'empty'} disabled={action.busy || Boolean(uploaded)} onChange={event => { const file = event.target.files?.[0]; if (file) upload(file); }} />}</FormField><ParseOptions fileType={uploaded?.fileType} value={options} change={setOptions} disabled={action.busy || Boolean(finished)} />
        {action.busy && !uploaded && <progress aria-label="更新文件上传进度" max={1} value={uploadProgress} />}
        {uploaded && <div className="access-actions"><span>{uploaded.fileName}</span><Button size="sm" disabled={action.busy || Boolean(finished)} onClick={() => setUploaded(null)}>更换更新文件</Button></div>}
        {parsed.loading && uploaded ? <Spinner label="解析更新文件" /> : parsed.error ? <EmptyState title="更新文件解析失败" description={parsed.error} action={<Button onClick={parsed.reload}>重试解析</Button>} /> : parsed.data && uploaded && <FileUpdateConfiguration key={JSON.stringify([uploaded.fileId, options, parsed.data, source.currentVersion])} source={source} actor={actor} tables={tables} uploaded={uploaded} options={options} initial={parsed.data.sheets} action={action} changed={() => changed()} completed={setFinished} />}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}
    </section>;
}
