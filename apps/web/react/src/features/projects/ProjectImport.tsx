import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import { ApiError, readToken } from '../../api/client';
import { importProjectFile, type LegacyProjectType } from '../../api/project-transfer';
import { prepareBasicTableProjectMigration, type TableProjectMigrationReport } from '../../editors/screen/tables/basic/project-migration';
import { projectMutationUncertain } from './mutation';
import { clearPending, readPending, savePending, type PendingImport } from './pendingCreation';

type FileInspection = { source: File; kind: 'scene' } | { source: File; kind: 'json'; format: 'json' | 'zip'; report: TableProjectMigrationReport; output: string | null } | { source: File; kind: 'invalid'; message: string };

function readFile(file: Blob, binary: boolean): Promise<string | ArrayBuffer> {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => reader.result === null ? reject(Error('无法读取项目文件')) : resolve(reader.result);
        reader.onerror = () => reject(Error('无法读取项目文件'));
        if (binary) reader.readAsArrayBuffer(file); else reader.readAsText(file, 'utf-8');
    });
}

function sceneOnlyProject(text: string, legacyType: LegacyProjectType) {
    const parsed: unknown = JSON.parse(text.replace(/^\uFEFF/, ''));
    const object = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    const root = object(parsed), project = object(root.project || root), config = object(project.config || root.config), scene = object(config.w3dProjectData), type = project.projectType ?? root.projectType;
    const hasScene = ['scene', 'components', 'variables', 'alarmRules'].some(key => Object.hasOwn(scene, key));
    return (type === '3d' || !type && (legacyType === '3d' || legacyType === 'auto' && hasScene)) && !(Array.isArray(root.pages) && root.pages.length) && !(Array.isArray(config.pages) && config.pages.length);
}

async function inspectFile(file: File, legacyType: LegacyProjectType): Promise<FileInspection> {
    let text = '';
    try {
        const head = new Uint8Array(await readFile(file.slice(0, 4), true) as ArrayBuffer);
        const format = head.length >= 4 && head[0] === 0x50 && head[1] === 0x4b ? 'zip' : 'json';
        if (format === 'zip') {
            const { unzipSync } = await import('fflate');
            let files: Record<string, Uint8Array>;
            try { files = unzipSync(new Uint8Array(await readFile(file, true) as ArrayBuffer)); }
            catch { throw Error('ZIP 文件无法读取'); }
            if (files['project-data.json'] && files['index.html']) throw Error('项目打包文件不能作为项目文件导入，请使用“导出项目”生成的项目文件');
            const entry = ['project.json', 'project-export.json', 'data/project.json'].find(name => files[name]);
            if (!entry) throw Error('ZIP 中没有可识别的项目文件');
            text = new TextDecoder().decode(files[entry]);
        } else text = await readFile(file, false) as string;
        const result = prepareBasicTableProjectMigration(text);
        return { source: file, kind: 'json', format, ...result };
    } catch (reason) {
        if (text) try { if (sceneOnlyProject(text, legacyType)) return { source: file, kind: 'scene' }; } catch { /* 格式错误继续显示预检结果。 */ }
        return { source: file, kind: 'invalid', message: reason instanceof SyntaxError ? '文件不是有效 JSON' : reason instanceof Error ? reason.message : '无法检查项目文件' };
    }
}

const reasons: Record<string, string> = {
    'unsupported-callback': '旧回调需处理', 'invalid-field-key': '字段标识无法确定', 'non-ordinary-table': '需要核对表格类型',
    'duplicate-field': '字段重复', 'unknown-presentation': '已有未知显示配置', 'unknown-migration': '已有未知转换配置',
    'dynamic-source-or-script': '动态来源或数据脚本', 'unrecognized-render': '显示代码无法自动转换',
    'existing-row-control': '已有行控制配置', 'unknown-row-control': '已有未知行控制配置', 'unrecognized-row-control': '行控制代码无法自动转换',
    'existing-column-sort': '已有排序配置', 'unknown-column-sort': '已有未知排序配置', 'existing-sort-migration': '已有排序转换', 'unknown-sort-migration': '已有未知排序转换', 'unrecognized-sort': '排序代码无法自动转换'
};

function migrationIssues(report: TableProjectMigrationReport) {
    return report.pages.flatMap(page => {
        const label = page.page || page.location.join('/') || '页面';
        return [
            ...(page.empty ? [`${label}：页面内容为空，已原样保留`] : []),
            ...(page.error ? [`${label}：${page.error}`] : []),
            ...page.tables.flatMap(table => {
                const owner = table.component || table.location.join('/') || '表格';
                return [
                    ...(table.dynamic ? [`${label} · ${owner}：动态来源或数据脚本需要核对`] : []),
                    ...table.manual.map(item => `${label} · ${owner} · 列 ${item.column.map(index => index + 1).join('.')} · ${item.field}：${reasons[item.reason] || '需要核对'}`)
                ];
            })
        ];
    });
}

function downloadReport(report: TableProjectMigrationReport) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })), anchor = document.createElement('a');
    anchor.href = url; anchor.download = '旧表格迁移检查.json'; anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ProjectImport({ actor: expectedActor, actorId, identityChanged = false, close, imported, review }: { actor?: string; actorId: string; identityChanged?: boolean; close: () => void; imported: () => void; review?: () => void }) {
    const [saved] = useState(() => {
        try { return { pending: actorId ? readPending(actorId, 'import') : null, error: '' }; }
        catch (reason) { return { pending: null, error: reason instanceof Error ? reason.message : '无法读取待确认的导入请求' }; }
    });
    const [actor] = useState(() => expectedActor ?? readToken()), [file, setFile] = useState<File | null>(null), [legacyType, setLegacyType] = useState<LegacyProjectType>(saved.pending?.legacyType ?? 'auto');
    const [pendingImport, setPendingImport] = useState<PendingImport | null>(saved.pending);
    const [busy, setBusy] = useState(false), [error, setError] = useState(saved.error), running = useRef(false);
    const [convert, setConvert] = useState(saved.pending?.convert ?? true), [inspection, setInspection] = useState<FileInspection | null>(null), [inspecting, setInspecting] = useState(false), generation = useRef(0);
    const blocked = identityChanged || !actor || !actorId || readToken() !== actor;
    const unsafeConversion = inspection?.kind === 'json' && (inspection.report.summary.duplicateKeys > 0 || inspection.report.summary.unreadablePages > 0 || inspection.report.summary.planned > 0 && inspection.output === null);
    useEffect(() => () => { generation.current++; }, []);
    const chooseFile = (next: File | null, type = legacyType) => {
        const current = ++generation.current; setFile(next); setInspection(null); setError(''); setInspecting(Boolean(next));
        if (!next) return;
        void inspectFile(next, type).then(result => { if (generation.current === current) { setInspection(result); setInspecting(false); } });
    };
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (!file || running.current || inspecting || !inspection || inspection.source !== file) return;
        if (blocked) { setError('登录身份已变化，请切回原账号后重新打开导入窗口'); return; }
        if (inspection.kind === 'invalid') { setError(inspection.message); return; }
        if (convert && unsafeConversion) { setError('当前文件无法安全转换，请修复文件或关闭转换后原样导入。'); return; }
        const input = convert && inspection.kind === 'json' && inspection.report.summary.planned > 0 && inspection.output !== null ? new File([inspection.output], inspection.format === 'zip' ? 'project.json' : file.name, { type: inspection.format === 'zip' ? 'application/json' : file.type || 'application/json', lastModified: file.lastModified }) : file;
        running.current = true; setBusy(true); setError('');
        const current = generation.current;
        let sent = false;
        let request: PendingImport | null = null;
        try {
            const bytes = await readFile(input, true) as ArrayBuffer;
            const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), byte => byte.toString(16).padStart(2, '0')).join('');
            if (generation.current !== current) return;
            if (readToken() !== actor) { setError('登录身份已变化，请切回原账号后重新操作'); return; }
            request = pendingImport ?? savePending({ kind: 'import', actorId, requestId: crypto.randomUUID(), digest, fileName: file.name, legacyType, convert });
            setPendingImport(request);
            if (request.digest !== digest || request.legacyType !== legacyType || request.convert !== convert) {
                setLegacyType(request.legacyType); setConvert(request.convert);
                setError('该文件或导入设置与待确认请求不同，请选择原文件，或先核对项目列表再清除记录。'); return;
            }
            sent = true;
            const id = await importProjectFile(input, legacyType, request.requestId);
            if (generation.current !== current) return;
            if (typeof id !== 'string' || !id.trim()) { setError('导入结果尚未确认，可使用同一文件继续确认。'); return; }
            if (readToken() !== actor) { setError('项目已导入，请切回原账号查看'); return; }
            clearPending(request); setPendingImport(null);
            imported(); close();
        } catch (reason) {
            if (generation.current !== current) return;
            if (!sent) setError(reason instanceof Error ? reason.message : '无法保存待确认记录');
            else if (readToken() !== actor || projectMutationUncertain(reason)) setError('导入结果尚未确认，可使用同一文件继续确认。');
            else {
                const message = reason instanceof Error ? reason.message : '项目导入失败';
                if (request && reason instanceof ApiError && [400, 413, 415, 422].includes(reason.status)) {
                    try { clearPending(request); setPendingImport(null); }
                    catch { setError(message + '。无法清除待确认记录。'); return; }
                }
                setError(message);
            }
        } finally { running.current = false; if (generation.current === current) setBusy(false); }
    };
    const discardImport = () => {
        if (!pendingImport) return;
        try { clearPending(pendingImport); setPendingImport(null); setError(''); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '无法清除待确认记录'); }
    };
    const requestClose = () => { if (!running.current) close(); };
    const issues = inspection?.kind === 'json' ? migrationIssues(inspection.report) : [];
    return <Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent title="导入项目" description="选择本系统导出的 JSON 或项目 ZIP 文件，将创建一个新项目。" showClose={!busy}>
        <form onSubmit={event => { void submit(event); }}>
            <FormField label="项目文件">{props => <Input {...props} type="file" accept=".json,.zip,application/json,application/zip" disabled={busy || blocked} onChange={event => chooseFile(event.target.files?.[0] || null)} />}</FormField>
            <FormField label="旧文件类型">{props => <Select {...props} label="旧文件类型" value={legacyType} disabled={busy || Boolean(pendingImport) || blocked} onValueChange={value => { const type = value as LegacyProjectType; setLegacyType(type); if (file) chooseFile(file, type); }} options={[
                { value: 'auto', label: '自动识别' }, { value: '2d', label: '二维项目' }, { value: '3d', label: '三维项目' }
            ]} />}</FormField>
            <p className="muted">仅在旧文件未记录项目类型时使用此选择；已记录类型的文件沿用原类型。</p>
            <p className="muted">新项目不继承协作者和分享；外部素材和数据源仍使用原地址。</p>
            <label><Checkbox checked={convert} disabled={busy || Boolean(pendingImport) || blocked} onCheckedChange={value => { setConvert(value === true); setError(''); }} />导入时转换可确定的旧表格配置</label>
            {pendingImport && <p role="status">「{pendingImport.fileName}」有待确认的导入，请重新选择相同文件继续确认；清除记录前请先核对项目列表。</p>}
            {blocked && <p role="status">登录状态已变化，请切回原账号后核对。</p>}
            {inspecting && <p role="status">正在检查项目文件…</p>}
            {inspection?.kind === 'scene' && <p role="status" className="muted">该三维项目没有二维页面，将按原样导入。</p>}
            {inspection?.kind === 'invalid' && <p role="status" className="form-error">{inspection.message}。请选择有效的项目文件。</p>}
            {inspection?.kind === 'json' && <><p role="status" className="muted">可转换 {inspection.report.summary.planned} 项，待核对 {inspection.report.summary.manual} 项，动态来源 {inspection.report.summary.dynamicTables} 个（含页面副本）。原文件不会修改。</p>
                {inspection.report.summary.emptyPages > 0 && <p role="status" className="muted">{inspection.report.summary.emptyPages} 个页面内容为空，将原样保留。</p>}
                {inspection.format === 'zip' && <p className="muted">ZIP 按原有导入规则读取项目数据；其他附件不会导入。</p>}
                {inspection.report.summary.preservedNumbers > 0 && <p role="status" className="muted">文件含高精度数字；转换副本保留原文，服务器导入后请核对相关数值。</p>}
                {unsafeConversion && <p role="status" className="form-error">{inspection.report.summary.duplicateKeys ? '文件包含重复字段，无法安全转换。' : inspection.report.summary.unreadablePages ? '存在无法读取的页面，无法安全转换。' : '当前浏览器不支持无损转换。'}可关闭转换后按原文件导入。</p>}
                {!inspection.report.losslessAvailable && !unsafeConversion && <p role="status" className="muted">当前浏览器不支持无损转换，本文件没有可转换的列，将按原样导入。</p>}
                {issues.length > 0 && <details><summary>待核对项目（{issues.length}）</summary><ul>{issues.slice(0, 100).map((item, index) => <li key={index}>{item}</li>)}</ul>{issues.length > 100 && <p className="muted">这里显示前 100 项，完整清单可下载。</p>}<Button type="button" size="sm" onClick={() => downloadReport(inspection.report)}>下载完整清单</Button></details>}
            </>}
            {error && <p role="alert" className="form-error">{error}</p>}
            <div className="dialog-actions"><Button type="button" disabled={busy} onClick={requestClose}>关闭</Button>
                {pendingImport && <Button type="button" disabled={busy || blocked} onClick={discardImport}>清除待确认记录</Button>}
                {pendingImport && review && <Button type="button" disabled={busy || blocked} onClick={() => { review(); close(); }}>返回项目列表核对</Button>}
                <Button type="submit" variant="primary" disabled={!file || busy || blocked || inspecting || !inspection || inspection.kind === 'invalid' || convert && unsafeConversion}>{busy && <Spinner />}{pendingImport ? '继续确认导入' : '导入项目'}</Button></div>
        </form>
    </DialogContent></Dialog>;
}
