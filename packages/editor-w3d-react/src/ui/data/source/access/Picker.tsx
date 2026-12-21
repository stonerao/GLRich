import { useEffect, useState } from 'react';
import { Badge, Button, Dialog, DialogContent, FieldRow, Input, Select } from '@w3d/ui';
import type { Config } from '../../../../core/index.js';
import type { W3DRuntime } from '../../../../runtime/scene.js';
import type { DataAccessCatalogItem } from '../../../../runtime/data/preview.js';
import { accessCatalogView } from './catalog.js';

export function DataAccessPicker({ source, componentType, runtime, label, update }: { source: Config; componentType: string; runtime: W3DRuntime | null; label: string; update(patch: Config): void }) {
    const [rows, setRows] = useState<DataAccessCatalogItem[]>([]), [loading, setLoading] = useState(false), [error, setError] = useState(''), [attempt, retry] = useState(0);
    const [open, setOpen] = useState(false), [keyword, setKeyword] = useState(''), [filter, setFilter] = useState('all'), [collapsed, setCollapsed] = useState<string[]>([]);
    const code = String(source.accessCode || '').trim(), property = String(source.bindProperty || (Array.isArray(source.bindProperties) ? source.bindProperties[0] || '' : ''));
    const view = accessCatalogView(rows, componentType, property, code, keyword, filter), selected = rows.find(row => row.accessCode === code);
    useEffect(() => {
        setRows([]); setError(''); setLoading(Boolean(runtime));
        if (!runtime) return;
        const controller = new AbortController();
        void runtime.getDataBinding().list(controller.signal).then(value => { if (!controller.signal.aborted) { setRows(value); setLoading(false); } }).catch(reason => {
            if (!controller.signal.aborted) { setError(reason instanceof Error ? reason.message : '目录读取失败'); setLoading(false); }
        });
        return () => controller.abort();
    }, [runtime, attempt]);
    const close = () => { setOpen(false); setKeyword(''); setFilter('all'); setCollapsed([]); };
    const choose = (accessCode: string) => { update(view.catalog.selectionPatch(source, rows, accessCode)); close(); };
    return <><FieldRow label="接入目录"><div className="w3dr-access-trigger"><Button aria-label={label} onClick={() => setOpen(true)}>{selected ? `${selected.accessName}（${selected.accessCode}）` : code ? `${String(source.accessName || code)}（当前编码未在目录中）` : '选择数据接入'}</Button>
        <Button size="sm" disabled={!selected} onClick={() => update(view.catalog.selectionPatch(source, rows, code, { forceParams: true }))}>同步接入参数</Button>
        <Button size="sm" disabled={!code} onClick={() => choose('')}>清除接入</Button></div></FieldRow>
        {view.guide && <p className="w3dr-property-message">当前组件推荐：{view.guide.propertyLabel || view.guide.methodLabel}；期望结构：{view.guide.formatHint}</p>}
        {view.recommended.length > 0 && <p className="w3dr-property-message">推荐接入：{view.recommended.join('，')}</p>}
        <p className="w3dr-property-message">{Array.isArray(selected?.inputParams) && selected.inputParams.length ? '参数可从接入定义同步；已有参数保留，显式同步会替换当前参数。' : '可手工填写编码和执行参数。'}</p>
        <Dialog open={open} onOpenChange={value => { if (value) setOpen(true); else close(); }}><DialogContent title="选择数据接入" description="按来源查找接口，选择只更新当前配置草稿。" className="w3dr-access-picker-dialog">
            <div className="w3dr-access-tools"><Input aria-label="搜索数据接入" value={keyword} placeholder="搜索名称、编码、表名、接口地址" onChange={event => setKeyword(event.target.value)} />
                <Select label="数据接入来源筛选" value={filter} options={view.filters} onValueChange={setFilter} /><Button size="sm" disabled={loading || !runtime} onClick={() => { setCollapsed([]); retry(value => value + 1); }}>刷新接入目录</Button></div>
            <p role="status" className="w3dr-property-message">{!runtime ? '场景尚未就绪，可关闭后手工填写编码。' : loading ? '正在加载数据接入…' : `共 ${view.total} 个结果`}</p>
            {error && <p role="alert" className="w3dr-error">{error}</p>}
            <div className="w3dr-access-results">{view.groups.map(group => <section key={group.value} className="w3dr-access-group"><Button variant="ghost" aria-expanded={!collapsed.includes(group.value)} onClick={() => setCollapsed(current => current.includes(group.value) ? current.filter(value => value !== group.value) : [...current, group.value])}>{group.label}（{group.items.length}）{collapsed.includes(group.value) ? '展开' : '收起'}</Button>
                {!collapsed.includes(group.value) && group.items.map(node => <Button key={node.access.accessCode} className="w3dr-access-option" aria-pressed={node.selected} onClick={() => choose(node.access.accessCode)}>
                    <span>{node.access.accessName || node.access.accessCode} <code>{node.access.accessCode}</code> <Badge tone={view.catalog.isDataAccessEnabled(node.access) ? 'success' : 'warning'}>{view.catalog.isDataAccessEnabled(node.access) ? '启用' : '禁用'}</Badge></span>
                    <span>{view.catalog.getDataAccessSubTitle(node.access)}</span><span>{node.recommended ? '推荐 · ' : node.score > 0 ? '可用 · ' : ''}{String(node.access.mode || 'pipeline')} · {String(node.access.resultType || 'list')}{node.selected ? ' · 已选择' : ''}</span>
                </Button>)}</section>)}{runtime && !loading && !error && !view.total && <p className="w3dr-property-message">没有匹配的数据接入</p>}</div>
            <div className="w3dr-dialog-actions"><span className="w3dr-property-message">当前：{selected?.accessName || code || '未选择'}</span><Button onClick={close}>关闭</Button></div>
        </DialogContent></Dialog>
    </>;
}
