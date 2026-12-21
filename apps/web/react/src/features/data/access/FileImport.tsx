import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { ArrowLeft, FileSpreadsheet } from 'lucide-react';
import { Button, Checkbox, CommitTextField, EmptyState, FormField, Input, Select, Spinner, Textarea } from '@w3d/ui';
import { importSourceFile, parseSourceFile, uploadSourceFile, type FileParseOptions, type ParsedSheet, type UploadedFile } from '../../../api/data-access';
import { useWorkspacePermission } from '../../../app/permissions';
import { useAction, useResource } from '../useResource';
import { DraftGuard } from './DraftGuard';
import { FileColumnOptions } from './files/ColumnOptions';
import { defaultFileParseOptions, ParseOptions, sourceFileAccept } from './files/ParseOptions';
import { fileWorkspace } from './files/navigation';
import { fileAccountRequest } from './files/session';
import './styles.css';

function Sheets({ initial, uploaded, options, sourceName, remark, actor, saved, action }: { initial: ParsedSheet[]; uploaded: UploadedFile; options: FileParseOptions; sourceName: string; remark: string; actor: string; saved: (id: string) => void; action: ReturnType<typeof useAction> }) {
    const [sheets, setSheets] = useState(initial.map(sheet => ({ ...sheet, included: true }))), [active, setActive] = useState(initial[0]?.sheetIndex);
    const current = sheets.find(sheet => sheet.sheetIndex === active), selected = sheets.filter(sheet => sheet.included);
    const canImport = !action.busy && Boolean(sourceName.trim()) && selected.length > 0;
    const patch = (index: number, value: Partial<ParsedSheet & { included: boolean }>) => setSheets(before => before.map(sheet => sheet.sheetIndex === index ? { ...sheet, ...value } : sheet));
    const restoreTypes = (sheet: ParsedSheet) => {
        const initialColumns = initial.find(item => item.sheetIndex === sheet.sheetIndex)!.columns;
        patch(sheet.sheetIndex, { columns: sheet.columns.map((column, index) => {
            const { dataType, maxLength, precision, scale } = initialColumns[index];
            return { ...column, dataType, maxLength, precision, scale };
        }) });
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        if (!canImport) return;
        const selection = selected.map(({ included: _included, previewData: _preview, ...sheet }) => ({ ...sheet, previewData: [] }));
        void action.run(() => fileAccountRequest(actor, () => importSourceFile(uploaded, sourceName.trim(), remark, options, selection)), result => saved(result.source.id));
    };
    return <form onSubmit={submit}><div className="access-sheet-tabs" role="group" aria-label="选择工作表">{sheets.map(sheet => <div key={sheet.sheetIndex} className="access-sheet-choice"><Checkbox aria-label={'导入工作表 ' + sheet.originalName} disabled={action.busy} checked={sheet.included} onCheckedChange={value => patch(sheet.sheetIndex, { included: value === true })} /><Button size="sm" variant={active === sheet.sheetIndex ? 'secondary' : 'ghost'} disabled={action.busy} onClick={() => setActive(sheet.sheetIndex)}>{sheet.originalName}<small>{sheet.totalRows} 行</small></Button></div>)}</div>
        {current && <section className="access-section"><div className="section-heading"><h2>{current.originalName} · 字段映射</h2><div className="access-actions"><span className="muted">{current.totalRows} 行 / {current.columns.length} 字段</span><Button size="sm" disabled={action.busy} onClick={() => restoreTypes(current)}>恢复识别类型</Button></div></div>
            <div className="access-table-scroll"><table className="project-table access-mapping-table"><thead><tr><th>原始字段</th><th>数据库字段</th><th>显示名称</th><th>类型</th><th>业务主键</th></tr></thead><tbody>{current.columns.map((column, index) => {
                const update = (value: Partial<typeof column>) => patch(current.sheetIndex, { columns: current.columns.map((item, i) => i === index ? { ...item, ...value } : item) });
                return <tr key={index}><td>{column.originalColumnName}</td><td><CommitTextField label={'数据库字段 ' + column.originalColumnName} value={column.dbColumnName} disabled={action.busy} onValueCommit={dbColumnName => {
                    update({ dbColumnName }); if (current.primaryKey === column.dbColumnName) patch(current.sheetIndex, { primaryKey: dbColumnName, columns: current.columns.map((item, i) => i === index ? { ...item, dbColumnName } : item) });
                }} /></td><td><CommitTextField label={'字段显示名称 ' + column.originalColumnName} value={column.columnAlias} disabled={action.busy} onValueCommit={columnAlias => update({ columnAlias })} /></td><td><Select label={'导入字段类型 ' + column.originalColumnName} disabled={action.busy} value={column.dataType} options={['VARCHAR', 'TEXT', 'INT', 'BIGINT', 'DECIMAL', 'DATE', 'DATETIME'].map(value => ({ value, label: value }))} onValueChange={dataType => update({ dataType })} /><FileColumnOptions column={column} disabled={action.busy} change={update} /></td>
                    <td><Checkbox aria-label={'业务主键 ' + column.originalColumnName} disabled={action.busy} checked={current.primaryKey ? current.primaryKey === column.dbColumnName : column.isPrimaryKey === true} onCheckedChange={value => patch(current.sheetIndex, { primaryKey: value === true ? column.dbColumnName : '', columns: current.columns.map((item, i) => ({ ...item, isPrimaryKey: value === true && i === index })) })} /></td></tr>;
            })}</tbody></table></div>
            <h3>文件预览 · 前 {current.previewData.length} 行</h3><div className="access-table-scroll"><table className="project-table"><thead><tr>{current.columns.map((column, index) => <th key={index}>{column.columnAlias || column.originalColumnName}</th>)}</tr></thead><tbody>{current.previewData.map((row, index) => <tr key={index}>{current.columns.map((_, i) => <td key={i}>{row[i] === null || row[i] === undefined ? '—' : String(row[i])}</td>)}</tr>)}</tbody></table></div>
        </section>}
        {action.error && <p role="alert" className="form-error">{action.error}</p>}<div className="access-import-footer"><p className="muted">将创建 {selected.length} 张数据表，保留已有文件来源。</p><Button type="submit" variant="primary" disabled={!canImport}>{action.busy && <Spinner />}导入选中的工作表</Button></div>
    </form>;
}

export function FileImport() {
    const location = useLocation(), permission = useWorkspacePermission();
    const query = new URLSearchParams(location.search);
    const back = fileWorkspace(location, query.get('datasourceId') || query.get('source') || undefined);
    return <main className="access-page workspace-agent-clearance">
        <header className="page-heading"><div><Link className="access-back" to={back}><ArrowLeft size={15} />文件来源</Link>
            <h1>导入文件</h1><p>支持 Excel、CSV、JSON、TXT（最大 100 MB）。核对解析结果与字段后导入。</p></div><FileSpreadsheet size={28} /></header>
        {permission.identityChanged ? <EmptyState title="登录状态已变化" description={permission.error} /> :
            permission.loading ? <Spinner label="读取数据管理权限" /> :
            permission.error ? <EmptyState title="权限读取失败" description={permission.error} action={<Button onClick={permission.retry}>重试权限</Button>} /> :
            permission.allows('datamanagement:manage') ? <FileImportForm actor={permission.actor} /> :
            <EmptyState title="无权导入文件" description="导入文件需要数据管理权限。" />}
    </main>;
}

function FileImportForm({ actor }: { actor: string }) {
    const navigate = useNavigate(), location = useLocation();
    const [uploaded, setUploaded] = useState<UploadedFile | null>(null), [options, setOptions] = useState(defaultFileParseOptions);
    const [name, setName] = useState(''), [remark, setRemark] = useState(''), [receipt, setReceipt] = useState(''), action = useAction();
    const [uploadProgress, setUploadProgress] = useState<number>();
    const parsed = useResource(JSON.stringify([uploaded?.fileId, options]), signal =>
        fileAccountRequest(actor, () => parseSourceFile(uploaded!, options, signal)), Boolean(uploaded));
    useEffect(() => { if (receipt) navigate(fileWorkspace(location, receipt), { replace: true }); }, [receipt, navigate, location]);
    const upload = (file: File) => {
        setUploadProgress(undefined);
        void action.run(() => fileAccountRequest(actor, () => uploadSourceFile(file, undefined, setUploadProgress)), value => {
            setUploaded(value);
            setOptions(defaultFileParseOptions(value.fileType));
            setName(file.name.replace(/\.[^.]+$/, ''));
        });
    };
    return <>
        <section className="access-section"><div className="access-form-grid"><FormField label="选择文件">{props => <Input {...props} key={uploaded?.fileId || 'empty'} type="file" accept={sourceFileAccept} disabled={action.busy || Boolean(uploaded)} onChange={event => { const file = event.target.files?.[0]; if (file) upload(file); }} />}</FormField>
            <FormField label="来源名称">{props => <Input {...props} aria-label="文件来源名称" value={name} maxLength={100} disabled={action.busy || Boolean(receipt)} onChange={event => setName(event.target.value)} />}</FormField></div>
            {action.busy && !uploaded && <progress aria-label="文件上传进度" max={1} value={uploadProgress} />}
            <ParseOptions fileType={uploaded?.fileType} value={options} change={setOptions} disabled={action.busy || Boolean(receipt)} />
            <FormField label="备注">{props => <Textarea {...props} rows={2} value={remark} disabled={action.busy || Boolean(receipt)} onChange={event => setRemark(event.target.value)} />}</FormField>
            {uploaded && <div className="access-actions"><span>{uploaded.fileName} · {Math.ceil(uploaded.fileSize / 1024)} KB</span><Button size="sm" disabled={action.busy || Boolean(receipt)} onClick={() => setUploaded(null)}>更换文件</Button></div>}
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
        </section>
        {parsed.loading && uploaded ? <div className="list-loading"><Spinner label="识别文件工作表" /></div> : parsed.error ? <EmptyState title="文件解析失败" description={parsed.error} action={<Button onClick={parsed.reload}>重新解析</Button>} /> : parsed.data && uploaded ?
            <Sheets key={JSON.stringify([uploaded.fileId, options, parsed.data])} initial={parsed.data.sheets} uploaded={uploaded} options={options} sourceName={name} remark={remark} actor={actor} saved={setReceipt} action={action} /> : <EmptyState title="选择文件开始" description="Excel 支持多工作表；CSV、TXT 可选择编码与分隔符，JSON 支持对象数组或二维数组。" />}
        <DraftGuard dirty={Boolean(uploaded && !receipt)} busy={action.busy && !receipt} />
    </>;
}
