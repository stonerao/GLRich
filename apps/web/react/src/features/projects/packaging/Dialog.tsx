import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, Checkbox, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import type { Project } from '../../../api/projects';
import { fetchShareReleases } from '../../../api/shares';
import { inspectPackage, packageIdentityError, packageProgress, savePackage, type PackageProgress, type PackageSource } from '../../../api/runtime-export';
import { useResource } from '../../data/useResource';
import { localSource, PackageSources, sourceIssue } from './Sources';
import './style.css';

const steps = ['基础配置', '接口源配置', '资源检查'];
const phases = { idle: '正在准备打包', choose: '请选择 ZIP 保存位置', prepare: '正在收集项目资源', download: '正在下载项目资源', assemble: '正在组装 Nginx 和项目文件并压缩' };
const mb = (bytes: number) => (bytes / 1048576).toFixed(1) + ' MB';
const validVersion = /^[0-9A-Za-z][0-9A-Za-z._-]{0,31}$/;

function Progress({ actor, signal }: { actor: string; signal: AbortSignal }) {
    const [progress, setProgress] = useState<PackageProgress>({ stage: 'idle', bytes: 0, total: 0 });
    useEffect(() => {
        let timer: number;
        const poll = async () => {
            try {
                const current = await packageProgress(actor, signal);
                if (!signal.aborted && current.stage !== 'idle') setProgress(current);
            } catch {
                // 进度查询失败时由保存请求返回最终结果。
            }
            if (!signal.aborted) timer = window.setTimeout(poll, 800);
        };
        timer = window.setTimeout(poll, 350);
        return () => window.clearTimeout(timer);
    }, [actor, signal]);
    const { stage, bytes, total } = progress;
    const measurable = stage === 'download' || stage === 'assemble';
    return <div className="package-progress" role="status">
        <Spinner />{phases[stage]}
        {measurable && <span>{mb(bytes)}{total > 0 && ' / ' + mb(total)}</span>}
        {measurable && total > 0 && <progress value={bytes} max={total} aria-label={stage === 'download' ? '项目资源下载进度' : '项目文件压缩进度'} />}
    </div>;
}

export default function PackageDialog({ project, actor, returnFocus, close }: {
    project: Project; actor: string; returnFocus: HTMLButtonElement | null; close(): void;
}) {
    const [step, setStep] = useState(0), [error, setError] = useState(''), [notice, setNotice] = useState('');
    const [name, setName] = useState(project.projectName), [version, setVersion] = useState('1.0.0');
    const [port, setPort] = useState('18080'), [lan, setLan] = useState(false), [openBrowser, setOpenBrowser] = useState(true);
    const [release, setRelease] = useState('draft'), [edited, setEdited] = useState<PackageSource[] | null>(null);
    const [path, setPath] = useState(''), [saving, setSaving] = useState<AbortSignal | null>(null);
    const pending = useRef<AbortController | null>(null);
    const releaseId = release === 'draft' ? undefined : release;
    const releases = useResource(project.id, signal => fetchShareReleases(project.id, signal));
    const inspection = useResource(release, signal => inspectPackage(project.id, releaseId, signal));
    const report = inspection.data, sources = edited ?? report?.sources ?? [];
    const live = sources.filter(source => source.mode === 'live').length;
    const versionError = validVersion.test(version) ? '' : '以字母或数字开头，仅支持字母、数字、点、下划线、短横线，最多 32 位';
    const changeStep = (next: number) => { setError(''); setNotice(''); setStep(next); };
    const recheck = () => { setEdited(null); inspection.reload(); changeStep(1); };
    useEffect(() => () => pending.current?.abort(), []);
    useEffect(() => {
        if (!saving) return;
        const check = () => { if (readToken() !== actor) pending.current?.abort(packageIdentityError); };
        window.addEventListener('storage', check);
        window.addEventListener('focus', check);
        return () => { window.removeEventListener('storage', check); window.removeEventListener('focus', check); };
    }, [actor, saving]);

    const submit = async (event: FormEvent) => {
        event.preventDefault();
        if (pending.current) return;
        if (readToken() !== actor) { setError(packageIdentityError); return; }
        if (step === 0) { changeStep(1); return; }
        if (!report || sources.some(sourceIssue)) return;
        if (step === 1) { changeStep(2); return; }
        if (report.blockers.length) return;
        const controller = new AbortController(), { signal } = controller;
        pending.current = controller;
        setSaving(signal); setError(''); setNotice('');
        try {
            const result = await savePackage({
                id: project.id, releaseId, name: name.trim(), version, port: Number(port), lan, openBrowser,
                fingerprint: report.fingerprint, sources: sources.map(({ id, mode, target }) => ({ id, mode, target: target.trim() }))
            }, actor, signal);
            if ('cancelled' in result) setNotice('已取消选择保存位置。');
            else if (result.filePath) setPath(result.filePath);
            else setError('无法确认打包结果，请检查保存目录。');
        } catch (reason) {
            if (signal.aborted && signal.reason !== packageIdentityError) setNotice('已请求取消打包，请检查保存目录。');
            else setError(signal.aborted ? packageIdentityError : reason instanceof Error ? reason.message : '项目打包失败');
        } finally {
            controller.abort();
            pending.current = null;
            setSaving(null);
        }
    };

    return <Dialog open onOpenChange={open => { if (!open && !pending.current) close(); }}>
        <DialogContent className="package-dialog" title={path ? '项目打包完成' : '项目打包'} showClose={!saving}
            description="Windows ZIP 包包含项目资源、启动工具和 Nginx。解压整个目录后双击「启动项目.exe」。"
            onCloseAutoFocus={event => { if (returnFocus?.isConnected) { event.preventDefault(); returnFocus.focus(); } }}>
            {path ? <>
                <p role="status">已保存到 {path}</p>
                <p className="muted">在交付电脑上打开「项目配置.exe」可修改服务地址和端口。</p>
                <div className="dialog-actions"><Button variant="primary" onClick={close}>完成</Button></div>
            </> : saving ? <>
                <Progress actor={actor} signal={saving} />
                <div className="dialog-actions"><Button onClick={() => pending.current?.abort()}>取消打包</Button></div>
            </> : <form onSubmit={submit}>
                <ol className="package-steps">{steps.map((label, index) => <li key={label} aria-current={step === index ? 'step' : undefined}>{index + 1}. {label}</li>)}</ol>
                <div className="package-body" key={step}>
                    {step === 0 ? <>
                        <div className="package-fields">
                            <FormField label="项目名称">{props => <Input {...props} autoFocus required maxLength={100} value={name} onChange={event => setName(event.target.value)} />}</FormField>
                            <FormField label="打包版本" error={versionError}>{props => <Input {...props} required maxLength={32} value={version} onChange={event => setVersion(event.target.value)} />}</FormField>
                        </div>
                        <FormField label="项目内容">{props => <Select {...props} label="项目内容" value={release} onValueChange={value => { setRelease(value); setEdited(null); }}
                            options={[{ value: 'draft', label: '当前已保存草稿' }, ...(releases.data ?? []).map(item => ({
                                value: item.id, label: (item.versionName || 'v' + item.versionNo) + (Number(item.isCurrentPublished) === 1 ? ' · 当前线上' : '')
                            }))]} />}</FormField>
                        {releases.loading && <Spinner label="正在读取项目版本" showLabel />}
                        {releases.error && <p className="form-error" role="alert">无法获取版本列表，仍可打包草稿。<Button size="sm" onClick={releases.reload}>重试</Button></p>}
                        <div className="package-fields">
                            <FormField label="访问范围">{props => <Select {...props} label="访问范围" value={lan ? 'lan' : 'local'} onValueChange={value => setLan(value === 'lan')}
                                options={[{ value: 'local', label: '仅本机' }, { value: 'lan', label: '局域网访问' }]} />}</FormField>
                            <FormField label="首选服务端口">{props => <Input {...props} required type="number" min={1024} max={65535} value={port} onChange={event => setPort(event.target.value)} />}</FormField>
                        </div>
                        {lan && <p className="package-warning">局域网内的其他设备也可访问项目、已保存的数据及代理接口，请在可信网络中使用。</p>}
                        <label className="package-open"><Checkbox checked={openBrowser} onCheckedChange={value => setOpenBrowser(value === true)} />启动后自动打开浏览器</label>
                        <p className="muted">端口占用时自动选择可用端口。开始打包时选择 ZIP 保存位置。</p>
                    </> : inspection.loading ? <Spinner label="正在分析项目资源与接口源" showLabel /> :
                        !report ? <p className="form-error" role="alert">{inspection.error || '无法读取项目检查结果。'} <Button size="sm" onClick={inspection.reload}>重新检查</Button></p> :
                        step === 1 ? <PackageSources sources={sources} change={setEdited} /> : <>
                            <strong>{name.trim()} · {version}</strong>
                            <dl className="package-summary">
                                <div><dt>项目内容</dt><dd>{report.pages} 个页面 · {report.scenes} 个三维场景</dd></div>
                                <div><dt>静态资源</dt><dd>约 {report.resources} 项引用</dd></div>
                                <div><dt>接口源</dt><dd>{live} 个实时代理 · {sources.length - live} 个本地快照</dd></div>
                                <div><dt>本地服务</dt><dd>{lan ? '局域网访问' : '仅本机'} · 首选端口 {port}</dd></div>
                            </dl>
                            {sources.some(localSource) && <p className="package-warning">部分实时地址指向本机，请确认交付电脑运行了相应服务。</p>}
                            {report.warnings.map((warning, index) => <p className="package-warning" key={index}>{warning}</p>)}
                            {report.blockers.map((blocker, index) => <p role="alert" className="form-error" key={index}>{blocker}</p>)}
                            {live > 0 && <p className="muted">实时代理需要连接业务服务，请在交付电脑上使用「项目配置.exe」检查网络连接。</p>}
                        </>}
                </div>
                {error && <p className="form-error" role="alert">{error}</p>}
                {notice && <p role="status">{notice}</p>}
                <div className="dialog-actions">
                    {step === 2 && <Button variant="ghost" onClick={recheck}>重新检查并重置接口源</Button>}
                    <Button onClick={close}>取消</Button>
                    {step > 0 && <Button onClick={() => changeStep(step - 1)}>上一步</Button>}
                    <Button variant="primary" type="submit" disabled={step === 0 ? !name.trim() || !!versionError :
                        !report || sources.some(sourceIssue) || step === 2 && report.blockers.length > 0}>{step === 2 ? '开始打包' : '下一步'}</Button>
                </div>
            </form>}
        </DialogContent>
    </Dialog>;
}
