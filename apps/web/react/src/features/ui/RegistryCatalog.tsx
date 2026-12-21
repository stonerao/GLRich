import { useMemo, useState } from 'react';
import { Badge, Button, EmptyState, Input, Panel, PanelBody, PanelHeader, Select, Spinner } from '@w3d/ui';
import { copyText } from '../../shared/clipboard';
import { useResource } from '../data/useResource';
import { ContextCatalog } from './ContextCatalog';
import './RegistryCatalog.css';

interface RegistryFile { path: string; content: string }
interface RegistryItem {
    name: string; title: string; description: string; files: RegistryFile[];
    meta: { layer: string; exports: string[]; states: string[]; businessAction?: string };
}
interface ExportInfo { name: string; kind: 'runtime' | 'type'; declarations: string[] }
interface RegistryIndex { items: RegistryItem[] }
interface ExportIndex { exports: ExportInfo[] }

const base = import.meta.env.BASE_URL + 'r/';
const layers: Record<string, string> = { atom: '原子', molecule: '组合字段', composition: '工作区组合' };
async function readIndex<T>(name: string, key: 'items' | 'exports', signal: AbortSignal): Promise<T> {
    const response = await fetch(base + name, { signal });
    if (!response.ok) throw Error('读取 Registry 失败（' + response.status + '）');
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object' || !Array.isArray((result as Record<string, unknown>)[key])) throw Error('Registry 文件格式不正确，请重新生成');
    return result as T;
}

export function RegistryCatalog() {
    const [query, setQuery] = useState(''), [layer, setLayer] = useState('all'), [message, setMessage] = useState('');
    const registry = useResource('ui-registry', signal => readIndex<RegistryIndex>('registry.json', 'items', signal));
    const symbols = useResource('ui-exports', signal => readIndex<ExportIndex>('exports.json', 'exports', signal));
    const entries = registry.data?.items || [], symbolMap = useMemo(() => new Map((symbols.data?.exports || []).map(item => [item.name, item])), [symbols.data]);
    const options = useMemo(() => [{ value: 'all', label: '全部层级' }, ...[...new Set(entries.map(item => item.meta.layer))].map(value => ({ value, label: layers[value] || value }))], [entries]);
    const filtered = useMemo(() => {
        const keyword = query.trim().toLocaleLowerCase();
        return entries.filter(item => (layer === 'all' || item.meta.layer === layer) && (!keyword || [item.name, item.title, item.description, item.meta.layer, ...item.meta.exports, ...item.meta.states, item.meta.businessAction || ''].join(' ').toLocaleLowerCase().includes(keyword)));
    }, [entries, layer, query]);
    const copy = async (value: string, label: string) => {
        try { await copyText(value); setMessage(label + '已复制'); }
        catch { setMessage('复制失败，请手动选择文本'); }
    };
    return <section className="registry-catalog" aria-labelledby="registry-catalog-title">
        <header className="registry-catalog__heading"><div><p className="eyebrow">MOGL / REGISTRY</p><h2 id="registry-catalog-title">组件目录</h2><p className="muted">查找原子控件与组合示例，查看公开类型、状态和宿主交互约定。</p></div>
            <div className="registry-catalog__links"><a href={base + 'registry.json'}>Registry 索引</a><a href={base + 'exports.json'}>公开导出</a><a href={base + 'contracts.json'}>类型声明</a></div>
        </header>
        <p className="registry-catalog__notice">这里提供开发期组件与示例；实际数据读取、保存和 Agent 业务动作由宿主命令处理。</p>
        <ContextCatalog />
        {registry.loading ? <div className="registry-catalog__loading"><Spinner label="读取组件目录" /></div> : registry.error ?
            <EmptyState title="组件目录读取失败" description={registry.error} action={<Button onClick={registry.reload}>重试目录</Button>} /> : <>
            <div className="registry-catalog__filters"><Input type="search" aria-label="搜索组件目录" placeholder="搜索组件、状态或导出名称" value={query} onChange={event => setQuery(event.target.value)} />
                <Select label="组件层级" value={layer} options={options} onValueChange={setLayer} />
                <Button onClick={() => { setQuery(''); setLayer('all'); }}>清空筛选</Button>
                <span aria-live="polite">{filtered.length} / {entries.length} 个示例{symbols.data ? ' · ' + symbols.data.exports.length + ' 个公开导出' : ''}</span>
            </div>
            {symbols.error && <p role="status" className="form-error">公开导出索引读取失败，仍可查看组件示例。<Button size="sm" onClick={symbols.reload}>重试导出索引</Button></p>}
            {message && <p role="status">{message}</p>}
            {!filtered.length ? <EmptyState title="没有匹配的组件" description="换一个关键词，或清空筛选查看全部示例。" /> :
                <ul className="registry-catalog__list">{filtered.map(item => <li key={item.name}>
                    <Panel density="compact"><PanelHeader title={item.title} eyebrow={'@mogl/' + item.name} actions={<Badge>{layers[item.meta.layer] || item.meta.layer}</Badge>} /><PanelBody>
                        <p>{item.description}</p><div className="registry-catalog__exports" aria-label={item.title + '的公开导出'}>{item.meta.exports.map(name => {
                            const symbol = symbolMap.get(name);
                            return <span key={name}><code>{name}</code>{symbol && <small>{symbol.kind === 'type' ? '类型' : '运行时'}</small>}</span>;
                        })}</div>
                        <p className="muted">状态：{item.meta.states.join(' · ')}</p>
                        {item.meta.businessAction && <p className="registry-catalog__contract"><strong>宿主交互：</strong>{item.meta.businessAction}</p>}
                        <div className="registry-catalog__actions"><Button size="sm" onClick={() => { void copy('@mogl/' + item.name, 'Registry 名称'); }}>复制名称</Button>
                            <a href={base + encodeURIComponent(item.name) + '.json'}>查看条目 JSON</a></div>
                        {item.files.map(file => <details key={file.path} className="registry-catalog__example"><summary>查看示例 · {file.path}</summary><div><Button size="sm" onClick={() => { void copy(file.content, '示例代码'); }}>复制示例</Button><pre><code>{file.content}</code></pre></div></details>)}
                    </PanelBody></Panel>
                </li>)}</ul>}
        </>}
    </section>;
}
