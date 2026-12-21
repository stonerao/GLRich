import { useMemo, useState } from 'react';
import { Badge, Button, EmptyState, Input, Select } from '@w3d/ui';
import catalog from './context-components.json';
import catalogUrl from './context-components.json?url';

export function ContextCatalog() {
    const [query, setQuery] = useState(''), [category, setCategory] = useState('all');
    const categories = [...new Set(catalog.components.map(item => item.category))];
    const filtered = useMemo(() => {
        const keyword = query.trim().toLocaleLowerCase();
        return catalog.components.filter(item => (category === 'all' || item.category === category) && (!keyword ||
            [item.name, item.category, item.description, item.legacySource, item.implementation, item.exportName || ''].join(' ').toLocaleLowerCase().includes(keyword)));
    }, [query, category]);
    return <details className="context-catalog"><summary>原二维平台上下文组件 · {catalog.components.length} 项</summary>
        <div className="context-catalog__body"><p className="muted">清单关联现有 React 文件。工作台组件需要各自的宿主与状态；公开原子组件可从 @w3d/ui 导入。条目状态以迁移记录为准。</p>
            <div className="context-catalog__filters"><Input type="search" aria-label="搜索上下文组件" placeholder="搜索名称、用途或源码路径" value={query} onChange={event => setQuery(event.target.value)} />
                <Select label="上下文组件分类" value={category} options={[{ value: 'all', label: '全部分类' }, ...categories.map(value => ({ value, label: value }))]} onValueChange={setCategory} />
                <Button size="sm" onClick={() => { setQuery(''); setCategory('all'); }}>清空组件筛选</Button><span aria-live="polite">{filtered.length} / {catalog.components.length} 项</span>
                <a href={catalogUrl}>查看清单 JSON</a></div>
            {!filtered.length ? <EmptyState title="没有匹配的上下文组件" description="换一个名称、用途或源码路径。" /> : categories.map(group => {
                const entries = filtered.filter(item => item.category === group);
                return entries.length > 0 && <section key={group} className="context-catalog__group"><h3>{group} <small>{entries.length}</small></h3><ul>
                    {entries.map(item => <li key={item.name}><div><strong>{item.name}</strong><p>{item.description}</p></div>
                        <div className="context-catalog__location"><code>{item.implementation}</code><small>{item.exportName ? '导出：' + item.exportName : 'containedIn' in item ? '包含于 ' + item.containedIn : '无独立导出'}</small></div>
                        <Badge tone={item.scope === 'package' ? 'success' : 'neutral'}>{item.scope === 'package' ? '@w3d/ui' : '工作台内部'}</Badge></li>)}
                </ul></section>;
            })}
        </div>
    </details>;
}
