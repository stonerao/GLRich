import { useMemo, useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, FieldRow, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import { fetchModelGroups, fetchModels, fetchModelSources, modelKinds, type SavedModel } from '../../../../api/models';
import { useResource } from '../../../../features/data/useResource';
import { usePageControlContext } from '../provider';
import { modelSourceType, modelSourceTypes } from './selection';

export function ModelPicker({ current, sourceId, choose, close, forAgent = false }: { current: string; sourceId: string; choose: (model: SavedModel) => void; close: () => void; forAgent?: boolean }) {
    const scope = usePageControlContext()?.scope, token = readToken(), owner = useMemo(() => ({ scope, token }), [scope, token]);
    const [category, setCategory] = useState('ALL'), [source, setSource] = useState(sourceId), [group, setGroup] = useState(''), [keyword, setKeyword] = useState(''), [type, setType] = useState('all'), [page, setPage] = useState(1), [revision, setRevision] = useState(0), [selected, setSelected] = useState<SavedModel | null>(null);
    const sources = useResource('model-picker-sources:' + revision, fetchModelSources, true, owner);
    const groups = useResource(JSON.stringify([source, revision]), signal => fetchModelGroups(source, signal), Boolean(source), owner);
    const query = JSON.stringify([source, group, keyword, type, page, revision]);
    const enabled = category === 'ALL' || Boolean(source);
    const models = useResource(query, signal => fetchModels({ datasourceId: source || undefined, groupId: group || undefined, modelName: keyword.trim(), modelType: type === 'all' ? undefined : type, pageNum: page, pageSize: 20, status: 1 }, signal), enabled, owner);
    const sourceOptions = [{ value: 'all', label: '全部数据源' }, ...(sources.data || []).filter(item => category === 'ALL' || modelSourceType(item) === category).map(item => ({ value: item.id, label: item.datasourceName + ' · ' + item.datasourceType + (item.status === 0 ? ' · 已禁用' : '') }))];
    if (source && !sourceOptions.some(item => item.value === source)) sourceOptions.push({ value: source, label: source + ' · 当前来源' });
    const groupOptions = [{ value: 'all', label: '全部分组' }, ...(groups.data || []).map(item => ({ value: item.id, label: item.groupName + (item.modelCount === undefined ? '' : ' · ' + item.modelCount) }))];
    const visible = models.data?.records || [], chosen = selected && visible.find(item => item.id === selected.id);
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="选择数据模型" description={forAgent ? '选中的数据模型将作为本页 Agent 对话的参考。' : '按来源、分组和名称查找，确认后更新当前组件请求草稿。'} className="screen-request-dialog">
        <div className="screen-request-body"><div className="screen-model-directory">
            <FieldRow label="来源类型"><Select label="模型来源类型" value={category} options={modelSourceTypes} onValueChange={value => { setCategory(value); setSource(''); setGroup(''); setPage(1); setSelected(null); }} /></FieldRow>
            <FieldRow label="数据源"><Select label="模型数据源" value={source || 'all'} options={sourceOptions} disabled={sources.loading} onValueChange={value => { setSource(value === 'all' ? '' : value); setGroup(''); setPage(1); setSelected(null); }} /></FieldRow>
            <FieldRow label="分组"><Select label="模型分组" value={group || 'all'} options={groupOptions} disabled={!source || groups.loading || Boolean(groups.error)} onValueChange={value => { setGroup(value === 'all' ? '' : value); setPage(1); setSelected(null); }} /></FieldRow>
            <FieldRow label="模型类型"><Select label="目录模型类型" value={type} options={[{ value: 'all', label: '全部模型' }, ...modelKinds.map(item => ({ value: item.code, label: item.description }))]} onValueChange={value => { setType(value); setPage(1); setSelected(null); }} /></FieldRow>
        </div><div className="screen-model-search"><Input aria-label="搜索目录模型" data-staged-draft-ignore placeholder="模型名称" value={keyword} onChange={event => { setKeyword(event.target.value); setPage(1); setSelected(null); }} /><Button variant="secondary" onClick={() => setRevision(value => value + 1)}>刷新模型目录</Button></div>
            {sources.error && <p className="form-error" role="alert">{sources.error}</p>}{groups.error && source && <p className="form-error" role="alert">{groups.error}</p>}
            {!enabled ? <EmptyState title="选择数据源以读取模型" /> : models.loading ? <Spinner label="读取目录模型" /> : models.error ? <p className="form-error" role="alert">{models.error}</p> : !visible.length ? <EmptyState title="没有匹配的模型" /> : <div className="screen-access-groups">{[...new Set(visible.map(item => item.groupId || ''))].map(id => <details open key={id}><summary>{visible.find(item => (item.groupId || '') === id)?.groupName || '未分组'}</summary><ul>{visible.filter(item => (item.groupId || '') === id).map(item => <li key={item.id}><Button className="screen-access-item" variant="ghost" aria-label={'选择模型 ' + item.modelName} aria-pressed={(selected?.id || current) === item.id} onClick={() => setSelected(item)}><strong>{item.modelName}</strong><span>{item.modelCode || item.id} · {item.modelType}</span></Button></li>)}</ul></details>)}</div>}
            <div className="screen-model-pages"><span role="status" className="muted">共 {models.data?.total ?? 0} 个模型 · 第 {page} 页</span><Button variant="ghost" disabled={models.loading || page <= 1} onClick={() => { setPage(value => value - 1); setSelected(null); }}>上一页模型</Button><Button variant="ghost" disabled={models.loading || !models.data || page * models.data.size >= models.data.total} onClick={() => { setPage(value => value + 1); setSelected(null); }}>下一页模型</Button></div>
        </div><div className="screen-request-actions"><Button variant="secondary" onClick={close}>取消选择模型</Button><Button disabled={!chosen || models.loading || Boolean(models.error)} onClick={() => { if (chosen && readToken() === token) choose(chosen); }}>使用此模型</Button></div>
    </DialogContent></Dialog>;
}
