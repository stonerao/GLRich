import { useRef, useState } from 'react';
import { BookOpen, FileArchive, FolderOpen, RefreshCcw, Trash2, Upload } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Input, Select, Spinner, Switch } from '@w3d/ui';
import { libraryAction, type Skill } from './api';
import { importSkill } from './importSkill';
import { useLibrary } from './useLibrary';
import './style.css';

export function Skills() {
    const { data, busy, error, notice, run, change, refresh } = useLibrary();
    const [query, setQuery] = useState(''), [filter, setFilter] = useState('全部'), [selected, select] = useState('');
    const [pending, setPending] = useState<Awaited<ReturnType<typeof importSkill>>>(), [updateId, setUpdateId] = useState('');
    const [reading, setReading] = useState<{ guidance: string; files?: Record<string, string> }>(), [remove, setRemove] = useState<Skill>();
    const folder = useRef<HTMLInputElement>(null), zip = useRef<HTMLInputElement>(null);
    const skills = data?.skills || [], categories = ['全部', ...new Set(skills.map(skill => skill.module))];
    const rows = skills.filter(skill => (filter === '全部' || skill.module === filter) &&
        [skill.name, skill.description, skill.source].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
    const current = rows.find(item => item.id === selected) || rows[0];
    function load(element: HTMLInputElement) {
        const files = Array.from(element.files || []);
        element.value = '';
        if (files.length) void run(() => importSkill(files), setPending);
    }
    function pick(input: HTMLInputElement | null, target = '') {
        setUpdateId(target);
        input?.click();
    }
    return <main className="desktop-library">
        <input type="file" hidden multiple ref={folder} {...{ webkitdirectory: '' }} onChange={event => load(event.target)} />
        <input type="file" hidden ref={zip} accept=".zip,.md" onChange={event => load(event.target)} />
        <header className="library-header"><h1>技能库</h1><div>
            <IconButton label="刷新技能" disabled={busy} onClick={() => void refresh()}><RefreshCcw size={16} /></IconButton>
            <Button disabled={busy} onClick={() => pick(folder.current)}><FolderOpen size={16} />从文件夹安装</Button>
            <Button variant="primary" disabled={busy} onClick={() => pick(zip.current)}><FileArchive size={16} />导入 ZIP 或 SKILL.md</Button></div></header>
        {busy && <Spinner label="正在读取技能" />}{error && <p className="form-error" role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
        <div className="library-layout"><aside>
            <Input aria-label="搜索技能" placeholder="搜索技能" value={query} onChange={event => setQuery(event.target.value)} />
            <Select label="适用模块" value={filter} options={categories.map(value => ({ value, label: value }))} onValueChange={setFilter} />
            {rows.map(item => <button type="button" key={item.id} aria-current={current?.id === item.id} onClick={() => select(item.id)}>
                <BookOpen size={16} />{item.name}<small>{item.enabled ? item.module : '已停用'}</small></button>)}
            {data && !rows.length && <p>没有匹配的技能</p>}
        </aside>{current ? <section className="library-detail">
            <div className="library-line"><h2>{current.name}</h2><span>{current.enabled ? '已启用' : '已停用'}</span>
                <Switch checked={current.enabled} aria-label="启用技能" disabled={busy} onCheckedChange={enabled => void change({ action: 'enableSkill', id: current.id, enabled })} /></div>
            <p>{current.description}</p><div className="library-row"><span>来源</span>{current.source} · {current.version}</div>
            <div className="library-row"><span>适用模块</span>{current.module}</div>
            <div className="library-row"><span>使用方式</span>聊天输入 / 选择技能</div>
            <div className="library-line"><Button disabled={busy || !current.enabled} onClick={() => void run(signal => libraryAction<{ guidance: string; files?: Record<string, string> }>({ action: 'read', id: current.id }, signal), setReading)}>查看正文</Button>
                {current.versions && <><Button disabled={busy} onClick={() => pick(zip.current, current.id)}><Upload size={15} />更新版本</Button>
                    <Button disabled={busy} onClick={() => pick(folder.current, current.id)}>从文件夹更新</Button><IconButton disabled={busy} label="卸载技能" onClick={() => setRemove(current)}><Trash2 size={16} /></IconButton></>}</div>
            {current.versions?.map(item => <div className="library-row" key={item.digest}><span>{item.version} · {new Date(item.installed).toLocaleString()}<small>SHA-256　{item.digest}</small></span>
                {current.digest === item.digest ? '当前版本' : <Button size="sm" disabled={busy} onClick={() => void change({ action: 'rollback', id: current.id, digest: item.digest })}>切换到此版本</Button>}</div>)}
            <p>仅使用 GLRich 内置内容和当前账号主动安装的副本。技能提供操作说明，插件和工具需单独授权。</p>
        </section> : <section className="library-detail">选择一个技能以查看内容</section>}</div>
        <Dialog open={Boolean(pending)} onOpenChange={open => { if (!open) setPending(undefined); }}><DialogContent title={updateId ? '更新技能' : '确认安装'}>
            {pending && <div className="library-form"><strong>{pending.name} · {pending.version}</strong><p>{pending.description}</p>
                <span>{pending.source} · {Object.keys(pending.files).length} 个文本文件 · {pending.module}</span>
                <span>声明的工具或依赖　{pending.tools}</span><small>只复制文本，不执行脚本。选用后会将相关说明发送到当前模型。</small>
                <details><summary>查看内容</summary><pre className="library-source">{pending.files['SKILL.md']}</pre></details>
                <Button variant="primary" disabled={busy} onClick={() => { setPending(undefined); void change({ ...pending, id: updateId, action: 'install' }, next => {
                    select(updateId || next.skills.at(-1)?.id || ''); setQuery(''); setFilter('全部');
                }); }}>确认{updateId ? '更新' : '安装'}</Button></div>}
        </DialogContent></Dialog>
        <Dialog open={Boolean(reading)} onOpenChange={open => { if (!open) setReading(undefined); }}><DialogContent title={current?.name || '查看技能'}>
            <pre className="library-source">{reading?.guidance}</pre>{Object.keys(reading?.files || {}).map(file => <div key={file}>{file}</div>)}
        </DialogContent></Dialog>
        <Dialog open={Boolean(remove)} onOpenChange={open => { if (!open) setRemove(undefined); }}><DialogContent title="卸载技能">
            <p>将移除「{remove?.name}」的全部已安装版本。</p><Button onClick={() => { setRemove(undefined); void change({ action: 'removeSkill', id: remove?.id }); }}>确认卸载</Button>
        </DialogContent></Dialog>
    </main>;
}
