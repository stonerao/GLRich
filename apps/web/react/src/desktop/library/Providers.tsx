import { useEffect, useState } from 'react';
import { ArrowLeft, Box, Check, ChevronRight, CirclePlus, Cloud, Pencil, Plug, Plus, RefreshCcw, Star, Trash2 } from 'lucide-react';
import { Button, Dialog, DialogContent, IconButton, Input, Select, Spinner, Switch } from '@w3d/ui';
import { libraryAction, siteModels, type Model, type Provider, type Protocol, type SiteModel } from './api';
import { requestUrl, templates } from './templates';
import { useLibrary } from './useLibrary';
import './style.css';

const formats = [{ value: 'openai', label: 'OpenAI Chat Completions (/v1/chat/completions)' }, { value: 'anthropic', label: 'Anthropic Messages (/v1/messages)' }];
const newModel = (): Model => ({ id: '', name: '', model: '', enabled: true, context: 128000, maxTokens: 8192, tools: true, vision: false });
const textMatch = (name: string, query: string) => name.toLowerCase().includes(query.trim().toLowerCase());

function ModelForm({ initial, save }: { initial: Model; save: (value: Model) => void }) {
    const [model, update] = useState(initial);
    return <form className="library-form" onSubmit={event => { event.preventDefault(); save({ ...model, name: model.name.trim() || model.model.trim() }); }}>
        <label>请求模型名或部署名<Input required autoFocus value={model.model} onChange={event => update({ ...model, model: event.target.value })} /></label>
        <label>显示名称<Input placeholder={model.model || '默认使用请求模型名'} value={model.name} onChange={event => update({ ...model, name: event.target.value })} /></label>
        <div className="library-pair"><label>上下文窗口<Input type="number" required min={model.maxTokens} value={model.context} onChange={event => update({ ...model, context: Number(event.target.value) })} /></label>
            <label>最大输出<Input type="number" required min={1} max={model.context} value={model.maxTokens} onChange={event => update({ ...model, maxTokens: Number(event.target.value) })} /></label></div>
        <div className="library-line"><Switch checked={model.tools} aria-label="工具调用" onCheckedChange={tools => update({ ...model, tools })} />工具调用
            <Switch checked={model.vision} aria-label="视觉" onCheckedChange={vision => update({ ...model, vision })} />视觉</div>
        <Button type="submit" variant="primary">确认模型</Button>
    </form>;
}

export function Providers() {
    const { data, change, busy, error, notice, run, refresh, setNotice, setError } = useLibrary();
    const [site, setSite] = useState<SiteModel[]>([]), [siteFailed, setSiteFailed] = useState(false), [epoch, setEpoch] = useState(0);
    const [adding, setAdding] = useState(false), [query, setQuery] = useState(''), [draft, setDraft] = useState<Provider>();
    const [key, setKey] = useState(''), [editing, setEditing] = useState<number>(), [remove, setRemove] = useState(false);
    const [status, setStatus] = useState<Record<string, string>>({});
    useEffect(() => {
        const controller = new AbortController();
        void siteModels(controller.signal).then(result => { setSite(result.models); setSiteFailed(false); })
            .catch(() => { if (!controller.signal.aborted) setSiteFailed(true); });
        return () => controller.abort();
    }, [epoch]);
    const saved = data?.providers.find(item => item.id === draft?.id);
    const dirty = Boolean(draft && (key || JSON.stringify(draft) !== JSON.stringify(saved)));
    const canLeave = () => !dirty || window.confirm('放弃尚未保存的连接修改？');
    function select(provider?: Provider) {
        setDraft(provider); setAdding(false); setKey(''); setQuery(''); setEditing(undefined); setError(''); setNotice('');
    }
    function create(name: string, baseUrl: string, protocol: Protocol = 'openai') {
        select({ id: '', name: name === '创建自定义供应商' ? '' : name, baseUrl, protocol, timeout: 90, enabled: true, configured: false, models: [] });
    }
    const prefer = (id: string) => <IconButton type="button" size="sm" disabled={busy || dirty} label={data?.preferred === id ? '取消默认模型' : '设为默认模型'}
        onClick={() => void change({ action: 'prefer', id: data?.preferred === id ? '' : id })}><Star size={16} fill={data?.preferred === id ? 'currentColor' : 'none'} /></IconButton>;
    const test = (id: string) => run(signal => libraryAction<{ status: string }>({ action: 'test', id }, signal), result => {
        setStatus(values => ({ ...values, [id]: result.status === 'stop' ? '文本可用' : '已响应 · ' + result.status }));
    });
    const rows = draft?.models || [];
    const editModels = (models: Model[]) => { if (draft) setDraft({ ...draft, models }); };
    const filtered = templates.map(group => ({ ...group, items: group.items.filter(([name]) => textMatch(name + group.title, query)) })).filter(group => group.items.length);
    return <main className="desktop-library">
        <header className="library-header"><div>{adding && <IconButton label="返回模型供应商" onClick={() => select()}><ArrowLeft size={18} /></IconButton>}
            <h1>{adding ? '添加供应商' : '模型供应商'}</h1></div>
            {adding ? <Input aria-label="搜索供应商模板" placeholder="搜索模板" value={query} onChange={event => setQuery(event.target.value)} /> :
                <div><IconButton label="刷新模型" disabled={busy} onClick={() => { if (canLeave()) { select(); setEpoch(value => value + 1); void refresh(); } }}><RefreshCcw size={16} /></IconButton>
                    <Button variant="primary" disabled={busy || !data} onClick={() => { if (canLeave()) { select(); setAdding(true); } }}><Plus size={16} />添加供应商</Button></div>}</header>
        {busy && <Spinner label="正在处理模型配置" />}{error && <p role="alert" className="form-error">{error}</p>}{notice && <p role="status">{notice}</p>}
        {adding ? <section className="library-templates"><p>选择接口模板后，按供应商控制台核对地址、套餐权限和模型名。</p>
            {filtered.map(group => <section key={group.title}><h2>{group.title}</h2><div className="library-grid">
                {group.items.map(([name, baseUrl, format]) => <button type="button" key={name} onClick={() => create(name, baseUrl, format)}>
                    <span className="library-mark">{name.startsWith('创建') ? <Plus size={19} /> : name.slice(0, 2)}</span>
                    <span>{name}{!baseUrl && !name.startsWith('创建') && <small>按控制台填写地址</small>}</span><ChevronRight size={16} /></button>)}</div></section>)}
            {!filtered.length && <p>没有匹配的模板。<Button onClick={() => create('', '')}>创建自定义供应商</Button></p>}</section> :
            data && <div className="library-layout"><aside><Input aria-label="搜索供应商" placeholder="搜索供应商" value={query} onChange={event => setQuery(event.target.value)} />
                <button type="button" aria-current={!draft} onClick={() => { if (canLeave()) select(); }}><Cloud size={17} />站点提供<small>{site.length}</small></button>
                <h2>我的供应商</h2>
                {data.providers.filter(item => textMatch(item.name, query)).map(item => <button type="button" key={item.id} aria-current={draft?.id === item.id} onClick={() => { if (canLeave()) select(item); }}>
                    <Box size={17} />{item.name}<small>{item.enabled ? item.models.filter(m => m.enabled).length + ' 个' : '已停用'}</small></button>)}
                {draft && !draft.id && <button type="button" aria-current="true"><CirclePlus size={17} />{draft.name || '新供应商'}</button>}
                {!data.providers.length && !draft && <p>添加个人连接后，可在聊天中选择模型。</p>}</aside>
                {!draft ? <section className="library-detail"><h2>站点提供</h2><p>由站点管理员维护。选择星标设置本机默认模型。</p>
                    {site.map(model => <div className="library-row" key={model.id}><Cloud size={18} /><strong>{model.displayName}</strong><small>{model.protocol} {model.modalities?.includes('image') ? ' · 视觉' : ''}</small>{prefer(model.id)}</div>)}
                    {!site.length && <p>{siteFailed ? '站点模型目录暂不可用，请检查站点版本或刷新。' : '站点暂未提供可用模型。'}</p>}</section> :
                    <form className="library-detail library-form" onSubmit={event => {
                        event.preventDefault();
                        void change({ ...draft, action: 'provider', key }, next => {
                            select(next.providers.find(item => item.id === draft.id) || next.providers.at(-1)); setStatus({});
                        });
                    }}>
                        <div className="library-line"><Box size={22} /><h2>{draft.name || '新供应商'}</h2><span>{draft.enabled ? '启用' : '停用'}</span>
                            <Switch aria-label="启用供应商" checked={draft.enabled} onCheckedChange={enabled => setDraft({ ...draft, enabled })} />
                            {draft.id && <IconButton type="button" label="移除供应商" onClick={() => setRemove(true)}><Trash2 size={16} /></IconButton>}</div>
                        <div className="library-pair"><label>名称<Input required value={draft.name} onChange={event => setDraft({ ...draft, name: event.target.value })} /></label>
                            <label>超时（秒）<Input required type="number" min={5} max={180} value={draft.timeout} onChange={event => setDraft({ ...draft, timeout: Number(event.target.value) })} /></label></div>
                        <label>Base URL<Input required type="url" placeholder="https://… 或 http://127.0.0.1:8090" value={draft.baseUrl} onChange={event => setDraft({ ...draft, baseUrl: event.target.value })} /></label>
                        <label>API 格式<Select label="API 格式" value={draft.protocol} options={formats} onValueChange={value => setDraft({ ...draft, protocol: value as Protocol })} /></label>
                        <small>请求地址　{requestUrl(draft.baseUrl, draft.protocol) || '待填写'}</small>
                        <label>API Key<Input autoComplete="new-password" type="password" value={key} placeholder={saved?.configured && saved.baseUrl === draft.baseUrl && saved.protocol === draft.protocol ? '••••••••　留空保留本机密钥' : '远程连接必填，本机服务可留空'} onChange={event => setKey(event.target.value)} /></label>
                        <div className="library-line"><h2>模型列表</h2><Button type="button" size="sm" onClick={() => setEditing(rows.length)}><Plus size={15} />添加模型</Button></div>
                        {!rows.length && <p>添加请求模型名，保存后即可测试。</p>}
                        {rows.map((item, index) => <div className="library-row" key={item.id || index}><span><strong>{item.name}</strong>
                            <small>{item.model} · {item.context.toLocaleString()} 上下文{item.vision && ' · 视觉'}{item.tools && ' · 工具'} · {status[item.id] || '待测试'}</small></span>
                            {item.id && prefer(item.id)}
                            <IconButton type="button" label="测试连接" disabled={busy || dirty || !item.enabled || !draft.enabled} onClick={() => void test(item.id)}><Plug size={16} /></IconButton>
                            <IconButton type="button" label="编辑模型" onClick={() => setEditing(index)}><Pencil size={15} /></IconButton>
                            <IconButton type="button" label="删除模型" onClick={() => editModels(rows.filter((_, i) => index !== i))}><Trash2 size={15} /></IconButton>
                            <Switch aria-label={'启用 ' + item.name} checked={item.enabled} onCheckedChange={enabled => editModels(rows.map((row, i) => i === index ? { ...row, enabled } : row))} /></div>)}
                        <div className="library-line"><small>个人密钥由 Windows 在本机加密保存。</small><Button type="submit" variant="primary" disabled={!dirty || busy}><Check size={16} />保存配置</Button></div>
                    </form>}</div>}
        <Dialog open={editing !== undefined} onOpenChange={open => { if (!open) setEditing(undefined); }}><DialogContent title={editing === rows.length ? '添加模型' : '编辑模型'}>
            {editing !== undefined && <ModelForm initial={rows[editing] || newModel()} save={model => {
                const next = [...rows]; next[editing] = model; editModels(next); setEditing(undefined);
            }} />}</DialogContent></Dialog>
        <Dialog open={remove} onOpenChange={setRemove}><DialogContent title="移除供应商"><p>将从本机移除「{draft?.name}」及其密钥和模型。历史会话仍会保留。</p>
            <Button disabled={busy} onClick={() => { setRemove(false); void change({ action: 'removeProvider', id: draft?.id }, () => select()); }}>确认移除</Button></DialogContent></Dialog>
    </main>;
}
