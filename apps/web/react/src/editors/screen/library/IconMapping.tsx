import { useLayoutEffect, useRef, useState } from 'react';
import { Badge, Button, Dialog, DialogContent, Input, Select } from '@w3d/ui';
import { isLibraryCombination, type LibraryItem } from './catalog';
import { getComponentIconManifestInfo, getIconSourceLabel, resolveComponentIcon } from './icons';

export function IconMapping({ items, close }: { items: LibraryItem[]; close: () => void }) {
    const [keyword, setKeyword] = useState(''), [mode, setMode] = useState('all'), [page, setPage] = useState(1);
    const scroll = useRef<HTMLDivElement>(null);
    const rows = items.flatMap(item => {
        if (isLibraryCombination(item)) return [];
        const resolved = resolveComponentIcon(item), manifest = getComponentIconManifestInfo(item);
        const row = { item, resolved, source: getIconSourceLabel(resolved.source), manifestIcon: String(manifest.icon || '-'), manifestType: String(manifest.componentType || '-') };
        return [{ ...row, search: [item.categoryName, item.title, item.key, item.chartKey, item.conKey, resolved.iconKey, resolved.label, row.source, resolved.ruleId, resolved.reason, row.manifestIcon, row.manifestType].join(' ').toLocaleLowerCase() }];
    });
    const fallback = rows.filter(row => row.resolved.fallback).length;
    const filtered = rows.filter(row => (mode !== 'fallback' || row.resolved.fallback) && (mode !== 'custom' || row.item.package === 'CustomComponents') && row.search.includes(keyword.trim().toLocaleLowerCase()));
    const pages = Math.max(1, Math.ceil(filtered.length / 12)), at = Math.min(page, pages);
    useLayoutEffect(() => {
        if (scroll.current) scroll.current.scrollTop = 0;
    }, [at, keyword, mode]);
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="组件图标映射" description="查看当前可用组件的图标来源、规则及 manifest 声明。" className="screen-icon-mapping-dialog">
        <div className="screen-icon-mapping-filters"><Input aria-label="搜索图标映射" placeholder="搜索名称、key、图标或规则" value={keyword} onChange={event => { setKeyword(event.target.value); setPage(1); }} /><Select label="图标映射筛选" value={mode} onValueChange={value => { setMode(value); setPage(1); }} options={[{ value: 'all', label: '全部' }, { value: 'fallback', label: '默认图标' }, { value: 'custom', label: '自定义组件' }]} /></div>
        <div className="screen-icon-mapping-summary" role="status"><Badge>共 {rows.length} 个组件</Badge><Badge tone="warning">默认图标 {fallback}</Badge><Badge tone="success">已匹配 {rows.length - fallback}</Badge></div>
        <div ref={scroll} className="screen-icon-mapping-scroll"><table className="screen-icon-mapping-table"><thead><tr><th>图标</th><th>组件</th><th>来源</th><th>规则</th><th>原因</th><th>manifest</th><th>key</th></tr></thead><tbody>{filtered.slice((at - 1) * 12, at * 12).map(row => { const Icon = row.resolved.icon; return <tr key={row.item.key + ':' + row.item.chartKey}><td><Icon size={20} /><code>{row.resolved.iconKey}</code></td><td><strong>{row.item.title}</strong><small>{row.item.categoryName}</small></td><td><Badge tone={row.resolved.fallback ? 'warning' : 'success'}>{row.source}</Badge></td><td><code>{row.resolved.ruleId}</code></td><td>{row.resolved.reason}</td><td><span>icon</span><code>{row.manifestIcon}</code><span>type</span><code>{row.manifestType}</code></td><td><code>{row.item.key}</code><code>{row.item.chartKey}</code></td></tr>; })}</tbody></table></div>
        {!filtered.length && <p className="muted">暂无匹配的图标映射</p>}
        <nav className="screen-icon-mapping-pagination" aria-label="图标映射分页"><Button size="sm" disabled={at === 1} onClick={() => setPage(at - 1)}>上一页</Button><span>{at} / {pages} · {filtered.length} 项</span><Button size="sm" disabled={at === pages} onClick={() => setPage(at + 1)}>下一页</Button></nav>
    </DialogContent></Dialog>;
}
