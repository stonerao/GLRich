import { useEffect, useImperativeHandle, useRef, useState, useSyncExternalStore, type Ref } from 'react';
import { Button, Dialog, DialogContent, Menu, MenuContent, MenuItem, MenuSeparator, MenuTrigger } from '@w3d/ui';
import type { ProjectHost } from '@w3d/contracts';
import { asRecord, createProjectJSONExport, normalizeW3DProject, parseProjectJSON, type Config, type ProjectJSONExport, type W3DProject, type W3DSession } from '../../core/index.js';

export interface ProjectTransferHandle { importProject(text: string): boolean; exportProject(): ProjectJSONExport; downloadProject(): ProjectJSONExport; requestImport(): void; requestReload(): void }
export function ProjectTransfer({ session, host, getCamera, getProject, onExport, onError, ref }: { session: W3DSession; host?: ProjectHost; getCamera(): Config | null; getProject?(): W3DProject; onExport?(project: W3DProject): void; onError(message: string): void; ref?: Ref<ProjectTransferHandle> }) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot), input = useRef<HTMLInputElement>(null);
    const latest = useRef({ session, host, getCamera, onError }); latest.current = { session, host, getCamera, onError };
    const epoch = useRef(0), busy = useRef(false), pickerBaseline = useRef<W3DProject | null>(null);
    const [working, setWorking] = useState(false), [message, setMessage] = useState('');
    const [confirmation, setConfirmation] = useState<{ kind: 'import' | 'reload'; expected: W3DProject } | null>(null);
    useEffect(() => { setConfirmation(null); setMessage(''); busy.current = false; setWorking(false); pickerBaseline.current = null; return () => { epoch.current++; }; }, [session]);
    const exportProject = () => createProjectJSONExport(getProject ? getProject() : session.getSnapshot().document, getCamera());
    const importProject = (text: string) => session.execute({ type: 'replace_project', projectData: parseProjectJSON(text), expected: session.getSnapshot().document });
    const chooseFile = () => { pickerBaseline.current = session.getSnapshot().document; input.current?.click(); };
    const reload = async () => {
        if (!host?.reload) { onError('当前宿主未开放重新加载'); return; }
        const current = session.getSnapshot();
        if (current.saving || current.applying || current.agentExecuting) { onError('当前操作尚未完成，请稍后重试'); return; }
        const owner = session, sequence = epoch.current;
        busy.current = true; setWorking(true); onError(''); setMessage('');
        try { await host.reload(); if (latest.current.session === owner && epoch.current === sequence) setMessage('已请求宿主重新加载工程'); }
        catch (reason) { if (latest.current.session === owner && epoch.current === sequence) onError(reason instanceof Error ? reason.message : '重新加载失败'); }
        finally { if (latest.current.session === owner && epoch.current === sequence) { busy.current = false; setWorking(false); } }
    };
    const request = (kind: 'import' | 'reload') => {
        if (busy.current || session.getSnapshot().saving) throw new Error('当前操作尚未完成，请稍后重试');
        if (kind === 'reload' && !host?.reload) throw new Error('当前宿主未开放重新加载');
        const current = session.getSnapshot(); onError(''); setMessage('');
        if (current.dirty) setConfirmation({ kind, expected: current.document });
        else if (kind === 'import') chooseFile(); else void reload();
    };
    useImperativeHandle(ref, () => ({ importProject, exportProject, downloadProject, requestImport: () => request('import'), requestReload: () => request('reload') }));
    const readFile = async (file: File) => {
        if (busy.current) return;
        const owner = session, sequence = epoch.current, expected = pickerBaseline.current ?? session.getSnapshot().document;
        busy.current = true; setWorking(true); onError(''); setMessage('');
        try {
            const text = await file.text();
            if (latest.current.session !== owner || epoch.current !== sequence) return;
            session.execute({ type: 'replace_project', projectData: parseProjectJSON(text), expected });
            setMessage('工程已导入，请保存项目');
        } catch (reason) { if (latest.current.session === owner && epoch.current === sequence) onError(reason instanceof Error ? reason.message : '导入失败，请检查 JSON 文件格式'); }
        finally { if (latest.current.session === owner && epoch.current === sequence) { busy.current = false; setWorking(false); pickerBaseline.current = null; if (input.current) input.current.value = ''; } }
    };
    const downloadProject = () => {
        const result = exportProject(), url = URL.createObjectURL(new Blob([result.contents], { type: 'application/json' })), link = document.createElement('a');
        try { link.href = url; link.download = result.filename; document.body.appendChild(link); link.click(); }
        finally { link.remove(); URL.revokeObjectURL(url); }
        onExport?.(normalizeW3DProject(asRecord(parseProjectJSON(result.contents))));
        setMessage('工程已导出为 JSON 文件');
        return result;
    };
    const download = () => {
        onError('');
        try { downloadProject(); }
        catch (reason) { onError(reason instanceof Error ? reason.message : '导出失败'); }
    };
    const confirm = () => {
        if (!confirmation) return;
        const action = confirmation; setConfirmation(null);
        if (session.getSnapshot().document !== action.expected) { onError('工程已变化，请重新确认操作'); return; }
        if (action.kind === 'import') chooseFile(); else void reload();
    };
    const requestFromMenu = (kind: 'import' | 'reload') => { try { request(kind); } catch (reason) { onError(reason instanceof Error ? reason.message : '工程操作失败'); } };
    return <><Menu><MenuTrigger asChild><Button size="sm" aria-label="工程文件操作" disabled={working || snapshot.saving}>工程</Button></MenuTrigger><MenuContent onCloseAutoFocus={event => { if (confirmation) event.preventDefault(); }}><MenuItem onSelect={() => requestFromMenu('import')}>导入工程 JSON</MenuItem><MenuItem onSelect={download}>导出工程 JSON</MenuItem><MenuSeparator /><MenuItem disabled={!host?.reload} onSelect={() => requestFromMenu('reload')}>重新加载工程</MenuItem></MenuContent></Menu>
        <input ref={input} type="file" accept=".json,application/json" aria-label="选择工程 JSON" hidden onChange={event => { const file = event.target.files?.[0]; if (file) void readFile(file); }} />
        {(working || message) && <span role="status" className="w3dr-transfer-status">{working ? '正在处理工程文件…' : message}</span>}
        <Dialog open={Boolean(confirmation)} onOpenChange={open => { if (!open) setConfirmation(null); }}><DialogContent title={confirmation?.kind === 'import' ? '导入项目' : '重新加载项目'} description={confirmation?.kind === 'import' ? '当前有未保存的更改，确定要导入项目吗？导入后可以撤销。' : '当前有未保存的更改，重新加载将丢弃这些修改。'}>
            <div className="w3dr-dialog-actions"><Button onClick={() => setConfirmation(null)}>取消</Button><Button variant="danger" disabled={working || snapshot.saving} onClick={confirm}>{confirmation?.kind === 'import' ? '选择文件并导入' : '丢弃并重新加载'}</Button></div>
        </DialogContent></Dialog>
    </>;
}
