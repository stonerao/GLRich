import { useEffect, useRef, useState } from 'react';
import { Button, CommitTextField, Dialog, DialogContent, FieldRow, NumericField, Select, Switch } from '@w3d/ui';
import { fetchModelGroups, modelKinds, type ModelSource } from '../../../api/models';
import { useResource } from '../useResource';
import type { ModelDraft } from './draft';
import { DatabasePicker } from './DatabasePicker';
import { SharedUsers } from './SharedUsers';
import { isModelSourceCompatible } from './source-navigation';

type PendingChange = { kind: 'source' | 'database'; value: string; identity: string };

export function BasicFields({ model, change, sources, ownerId, actor, disabled, onPendingChange }: { model: ModelDraft; change: (value: Partial<ModelDraft>) => void; sources: ModelSource[]; ownerId: string; actor: { id: string } | null; disabled?: boolean; onPendingChange: (pending: boolean) => void }) {
    const [pending, setPending] = useState<PendingChange | null>(null), pendingRef = useRef<PendingChange | null>(null);
    useEffect(() => () => onPendingChange(false), [onPendingChange]);
    const identity = JSON.stringify([model.datasourceId, model.sourceType, model.databaseName]), source = sources.find(item => item.id === model.datasourceId);
    const groups = useResource(model.datasourceId, signal => fetchModelGroups(model.datasourceId, signal), Boolean(model.datasourceId));
    const sourceOptions = sources.filter(source => isModelSourceCompatible(source, model.modelType)).map(source => ({ value: source.id, label: source.datasourceName + ' · ' + source.datasourceType, disabled: source.status !== 1 }));
    if (model.datasourceId && !sourceOptions.some(source => source.value === model.datasourceId)) sourceOptions.push({ value: model.datasourceId, label: '当前来源不可用 · 引用已保留', disabled: true });
    const groupOptions = [{ value: '__none', label: '未分组' }, ...(groups.data || []).filter(group => !group.ownerId || group.ownerId === ownerId).map(group => ({ value: group.id, label: group.groupName }))];
    if (model.groupId && !groupOptions.some(group => group.value === model.groupId)) groupOptions.push({ value: model.groupId, label: '当前分组引用' });
    const clearReferences = () => ({ factTable: '', fields: [], dimensionTables: [], tableRelations: [], modelConfig: { ...model.modelConfig, factTable: '', fields: [], tableRelations: [], dimensionTables: [], reactLayout: {} } });
    const hasReferences = Boolean(model.factTable || model.fields.length || model.dimensionTables.length || model.tableRelations?.length);
    const stage = (next: PendingChange) => { if (pendingRef.current) return; pendingRef.current = next; onPendingChange(true); setPending(next); };
    const close = () => { pendingRef.current = null; onPendingChange(false); setPending(null); };
    const changeSource = (id: string) => {
        const source = sources.find(item => item.id === id); if (!source || id === model.datasourceId) return;
        change({ datasourceId: id, sourceType: source.sourceType, datasourceType: source.datasourceType, databaseName: source.databaseName, groupId: '', ...clearReferences() });
    };
    const applyDatabase = (databaseName: string) => change({ databaseName, ...clearReferences() });
    const changeDatabase = (value: string) => {
        const name = value.trim(), current = model.databaseName?.trim() || '', fallback = source?.databaseName?.trim() || '';
        if (name === current) return;
        if ((name || fallback) === (current || fallback)) { change({ databaseName: name }); return; }
        if (hasReferences) stage({ kind: 'database', value: name, identity }); else applyDatabase(name);
    };
    return <section className="model-editor-section model-basic-fields"><h2>模型信息</h2><div className="model-basic-grid">
        <FieldRow label="模型名称 *"><CommitTextField label="模型名称" autoFocus={!model.modelName && !disabled} disabled={disabled} value={model.modelName} placeholder="例如：车间设备能耗" onValueCommit={modelName => change({ modelName })} /></FieldRow>
        <FieldRow label="模型编码"><CommitTextField label="模型编码" disabled={disabled} value={model.modelCode} placeholder="留空时自动生成" onValueCommit={modelCode => change({ modelCode })} /></FieldRow>
        <FieldRow label="数据源 *"><Select label="模型数据源" disabled={disabled} value={model.datasourceId} placeholder="选择数据源" options={sourceOptions} onValueChange={id => {
            if (id === model.datasourceId) return;
            if (hasReferences || model.groupId) stage({ kind: 'source', value: id, identity }); else changeSource(id);
        }} /></FieldRow>
        <FieldRow label="建模方式"><Select label="模型建模方式" disabled={disabled} value={model.modelType} options={modelKinds.filter(item => (item.code === 'API') === (model.modelType === 'API')).map(item => ({ value: item.code, label: item.description }))} onValueChange={value => change({ modelType: value as ModelDraft['modelType'] })} /></FieldRow>
        <FieldRow label="数据库 / Schema">{(source?.sourceType || model.sourceType)?.toLowerCase() === 'db' && model.modelType !== 'API' ? <DatabasePicker model={model} actor={actor} disabled={disabled} change={changeDatabase} /> : <CommitTextField label="模型数据库" disabled={disabled || model.sourceType === 'file' || model.sourceType === 'access' || model.modelType === 'API'} value={model.databaseName} placeholder="使用连接默认库" onValueCommit={changeDatabase} />}</FieldRow>
        <FieldRow label="模型分组"><Select label="模型分组" disabled={disabled || groups.loading} value={model.groupId || '__none'} options={groupOptions} onValueChange={value => change({ groupId: value === '__none' ? '' : value })} /></FieldRow>
        <FieldRow label="模型说明"><CommitTextField label="模型说明" multiline disabled={disabled} value={model.description} onValueCommit={description => change({ description })} /></FieldRow>
        <FieldRow label="共享范围"><Select label="模型共享范围" disabled={disabled} value={model.shareType || 'PRIVATE'} options={[{ value: 'PRIVATE', label: '仅自己' }, { value: 'PUBLIC', label: '平台用户可读' }, { value: 'CUSTOM', label: '指定用户可读' }]} onValueChange={shareType => change({ shareType })} /></FieldRow>
        {model.shareType === 'CUSTOM' && <FieldRow label="指定可读用户"><SharedUsers ids={model.sharedUserIds || []} actor={actor} disabled={disabled} change={sharedUserIds => change({ sharedUserIds })} /></FieldRow>}
        <FieldRow label="启用模型"><Switch aria-label="启用模型" disabled={disabled} checked={model.status !== 0} onCheckedChange={value => change({ status: value ? 1 : 0 })} /></FieldRow>
        <FieldRow label="查询缓存"><Switch aria-label="启用模型查询缓存" disabled={disabled} checked={model.enableCache === 1} onCheckedChange={value => change({ enableCache: value ? 1 : 0 })} /></FieldRow>
        {model.enableCache === 1 && <FieldRow label="缓存时长"><NumericField aria-label="模型缓存秒数" disabled={disabled} value={model.cacheDuration ?? 300} min={0} max={86400} step={1} unit="秒" onValueCommit={cacheDuration => change({ cacheDuration: cacheDuration! })} /></FieldRow>}
    </div><p className="muted">更换数据源会清空字段与图形关联，SQL 文本和未保存草稿仍保留。共享只开放模型读取；修改需要数据管理权限，并限所有者或超级管理员。</p>
        {groups.error && <p className="form-error" role="alert">{groups.error}</p>}
        {pending && <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title={pending.kind === 'source' ? '更换数据源' : '更换数据库'} description={pending.kind === 'source' ? '更换后将清空事实表、字段、关联和分组，SQL 文本会保留。' : '更换后将清空事实表、字段和关联，SQL 文本与模型分组会保留。'}>
            <p>{pending.kind === 'source' ? <>从「{source?.datasourceName || model.datasourceId}」更换为「{sources.find(item => item.id === pending.value)?.datasourceName || pending.value}」</> : <>从「{model.databaseName || source?.databaseName || '连接默认库'}」更换为「{pending.value || source?.databaseName || '连接默认库'}」</>}，将移除 {model.fields.length} 个字段和 {model.dimensionTables.length} 个关联。</p>
            {pending.identity !== identity && <p className="form-error" role="alert">数据来源已变化，请重新选择。</p>}
            <div className="dialog-actions"><Button onClick={close}>取消</Button><Button variant="danger" disabled={disabled || pending.identity !== identity || pending.kind === 'source' && !sources.some(item => item.id === pending.value && item.status === 1)} onClick={() => { if (pending.kind === 'source') changeSource(pending.value); else applyDatabase(pending.value); close(); }}>确认更换</Button></div>
        </DialogContent></Dialog>}
    </section>;
}
