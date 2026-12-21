import { useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import type { AccessDefinition } from '../../../../api/data-access';
import { accessSubtitle, accessType, accessTypes, filterAccesses } from './model';

export function AccessPicker({ items, selected, type, loading, error, reload, choose, close, forAgent = false }: { items: AccessDefinition[]; selected: string; type: string; loading: boolean; error: string; reload: () => void; choose: (item: AccessDefinition) => void; close: () => void; forAgent?: boolean }) {
    const [category, setCategory] = useState(type), [search, setSearch] = useState(''), [chosenId, setChosenId] = useState<string>();
    const filtered = filterAccesses(items, category, search), initial = items.filter(item => item.id === selected || item.accessCode === selected);
    const current = chosenId ? items.find(item => item.id === chosenId) : initial.length === 1 ? initial[0] : undefined;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="选择数据接入" description={forAgent ? '选中的数据接入将作为本页 Agent 对话的参考。' : '按名称、编码、表名或接口地址搜索，选择后返回组件草稿。'} className="screen-request-dialog">
        <div className="screen-request-body"><div className="screen-access-filters"><Select label="接入来源分类" value={category} options={accessTypes.map(type => ({ ...type, label: type.label + ' ' + (type.value === 'all' ? items.length : items.filter(item => accessType(item) === type.value).length) }))} onValueChange={setCategory} />
            <Input aria-label="搜索数据接入" data-staged-draft-ignore placeholder="搜索名称、编码、表名、接口地址" value={search} onChange={event => setSearch(event.target.value)} /><Button variant="secondary" onClick={reload} disabled={loading}>刷新接入列表</Button></div>
            <p className="muted" role="status">共 {filtered.length} 个结果{current ? ' · 当前选择 ' + current.accessName + '（' + current.accessCode + '）' : ''}</p>
            {loading ? <Spinner label="正在读取接入列表" /> : error ? <p className="form-error" role="alert">{error}</p> : !filtered.length ? <EmptyState title="没有匹配的数据接入" /> : <div className="screen-access-groups">{accessTypes.slice(1).map(type => {
                const group = filtered.filter(item => accessType(item) === type.value);
                return group.length > 0 && <details key={type.value} open><summary>{type.label} · {group.length}</summary><ul>{group.map(item => <li key={item.id}><Button variant="ghost" className="screen-access-item" aria-label={'选择接入 ' + item.accessName} aria-pressed={current?.id === item.id} onClick={() => setChosenId(item.id)}>
                    <strong>{item.accessName || item.accessCode}{item.status === 0 ? ' · 已禁用' : ''}</strong><span>{item.accessCode} · {item.mode}</span><small>{accessSubtitle(item)}</small></Button></li>)}</ul></details>;
            })}</div>}
        </div><div className="screen-request-actions"><Button variant="secondary" onClick={close}>取消选择</Button><Button disabled={!current || loading || Boolean(error)} onClick={() => { if (current) choose(current); }}>使用此接入</Button></div>
    </DialogContent></Dialog>;
}
