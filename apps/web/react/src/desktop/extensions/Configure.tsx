import { useState, type FormEvent } from 'react';
import { Button, Input } from '@w3d/ui';
import { extensionRequest, type Connection } from './api';
import { desktopAgentAvailable } from '../tabs';

export function Configure({ entry, busy, signal, save }: {
    entry?: Connection; busy: boolean; signal: AbortSignal; save: (config: object) => Promise<void>;
}) {
    const [profile, setProfile] = useState<Connection['profile']>(entry?.profile ?? 'blender');
    const [name, setName] = useState(entry?.name ?? 'Blender'), [program, setProgram] = useState(''), [port, setPort] = useState(String(entry?.port ?? 9876));
    const [args, setArgs] = useState(''), [cwd, setCwd] = useState(''), [env, setEnv] = useState('');
    const [picking, setPicking] = useState(false), [error, setError] = useState('');
    const [url, setUrl] = useState(''), [token, setToken] = useState(''), [manifest, setManifest] = useState('');
    const advanced = desktopAgentAvailable();
    async function importConfig(file: File) {
        try {
            if (file.size > 65536) throw new Error('插件清单不能超过 64 KB');
            const item = JSON.parse(await file.text());
            if (item.schemaVersion !== 1 || !['catalog', 'cli', 'http'].includes(item.profile) || typeof item.name !== 'string' ||
                item.args && (!Array.isArray(item.args) || !item.args.every((value: unknown) => typeof value === 'string'))) throw new Error('插件清单格式不正确');
            setName(item.name); setProfile(item.profile); setUrl(String(item.url || '')); setProgram(String(item.command || ''));
            setCwd(String(item.cwd || '')); setArgs((item.args || []).join('\n')); setEnv(''); setToken(''); setError('');
            setManifest(file.name + ' · ' + String(item.version || '未标记版本') + ' · ' + String(item.publisher || '未知发布者'));
        } catch (reason) { setError(reason instanceof Error ? reason.message : '清单读取失败'); }
    }
    async function browse() {
        setPicking(true); setError('');
        try { const path = await extensionRequest<string>('/browse', 'POST', {}, signal); if (path) setProgram(path); }
        catch (reason) { setError(reason instanceof Error ? reason.message : '无法选择程序'); }
        finally { setPicking(false); }
    }
    async function submit(event: FormEvent) {
        event.preventDefault(); setError('');
        const variables: Record<string, string> = Object.create(null);
        for (const line of env.split(/\r?\n/).filter(Boolean)) {
            const at = line.indexOf('='), key = line.slice(0, at);
            if (at < 1 || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(key) || Object.hasOwn(variables, key)) {
                setError('每行环境变量须为唯一的 KEY=value'); return;
            }
            variables[key] = line.slice(at + 1);
        }
        await save({ profile, name: name.trim(), command: program.trim(), port: Number(port), cwd, args: args.split(/\r?\n/).filter(Boolean), env: variables, url, token });
    }
    return <form className="extension-form" onSubmit={event => { void submit(event); }}>
        {advanced && !entry && <details><summary>从第三方插件清单导入</summary>
            <p>选择 JSON 清单，核对程序和参数后再登记。导入不会执行程序或读取凭据。</p>
            <code>{'{"schemaVersion":1,"name":"示例","profile":"http","url":"http://127.0.0.1:8000/mcp"}'}</code>
            <Input type="file" aria-label="选择插件清单" accept=".json" onChange={event => { const file = event.target.files?.[0]; if (file) void importConfig(file); }} /></details>}
        {manifest && <p className="muted">{manifest}</p>}
        <label>接入方式<select value={profile} onChange={event => {
            const next = event.target.value as Connection['profile']; setToken(''); setUrl(''); setManifest('');
            setProfile(next); setName(next === 'blender' ? 'Blender' : ''); setProgram(''); setArgs(''); setEnv(''); setCwd('');
        }}><option value="blender">Blender MCP · 场景只读</option><option value="catalog">STDIO MCP</option>
            {advanced && <><option value="http">Streamable HTTP MCP</option><option value="cli">CLI · 固定命令</option></>}</select></label>
        <label>连接名称<Input value={name} maxLength={48} required onChange={event => setName(event.target.value)} /></label>
        {profile === 'http' ? <><label>服务地址<Input type="url" value={url} required placeholder="https://…/mcp" onChange={event => setUrl(event.target.value)} /></label>
            <label>Bearer Token<Input autoComplete="new-password" type="password" placeholder="可选，本机加密保存" value={token} onChange={event => setToken(event.target.value)} /></label></> : <>
        <label>可执行文件<span className="extension-file"><Input value={program} required={profile !== 'blender'} placeholder={profile === 'blender' ? '自动查找本机 uvx.exe' : '选择本机 .exe 文件'} onChange={event => setProgram(event.target.value)} />
            <Button type="button" disabled={busy || picking} onClick={() => { void browse(); }}>浏览</Button></span></label>
        {profile === 'blender' ? <>
            <label>本机 Blender 插件端口<Input type="number" min={1} max={65535} value={port} required onChange={event => setPort(event.target.value)} /></label>
            <p className="muted">在 Blender 中启动 MCP 插件。使用 uvx 时，首次测试会准备 mcp-for-blender 2.5.0。</p>
        </> : <>
            <label>启动参数<textarea rows={3} value={args} placeholder="每行一个参数" onChange={event => setArgs(event.target.value)} /></label>
            <label>工作目录<Input value={cwd} placeholder="默认使用程序所在目录" onChange={event => setCwd(event.target.value)} /></label>
            <label>环境变量<textarea rows={2} value={env} placeholder="每行一个 KEY=value" onChange={event => setEnv(event.target.value)} /></label>
            {profile === 'cli' && <p className="muted">只运行指定程序与固定参数，每次执行前需确认。请勿在参数中填写密钥。</p>}
        </>}</>}
        {entry && <p className="muted">保存会替换启动配置，并清除这条连接已有的会话授权。</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <Button variant="primary" type="submit" disabled={busy || picking}>{busy ? '等待 Windows 确认…' : '保存连接'}</Button>
    </form>;
}
