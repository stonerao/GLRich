import { useState } from 'react';
import { Button, CommitTextField, SearchSelect, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { fetchModelDatabases } from '../../../api/models';
import { useResource } from '../useResource';
import type { ModelDraft } from './draft';

export function DatabasePicker({ model, actor, disabled, change }: { model: ModelDraft; actor: { id: string } | null; disabled?: boolean; change: (name: string) => void }) {
    const [open, setOpen] = useState(false), [, refreshToken] = useState(0), token = readToken();
    const identity = JSON.stringify([model.datasourceId, model.sourceType, model.datasourceType]);
    const resource = useResource(identity, async signal => {
        const ownedToken = readToken(), result = await fetchModelDatabases(model, signal);
        if (readToken() !== ownedToken) throw Error('登录状态已变化，请重新读取数据库列表');
        return { token: ownedToken, databases: result.databases };
    }, open && Boolean(model.datasourceId && actor && token && !disabled), actor || undefined);
    const stale = Boolean(resource.data && resource.data.token !== token);
    const databases = !stale ? resource.data?.databases : undefined;
    return <div className="model-database-picker">
        <div className="model-inline-fields"><CommitTextField label="模型数据库" disabled={disabled} value={model.databaseName} placeholder="使用连接默认库" onValueCommit={change} />
            <Button size="sm" disabled={disabled || !model.datasourceId} onClick={() => setOpen(value => !value)}>{open ? '收起列表' : '浏览数据库'}</Button></div>
        {open && <>{resource.loading ? <Spinner label="读取可用数据库" /> : resource.error || stale ? <p role="alert" className="form-error">{resource.error || '登录状态已变化，请重新读取数据库列表'} <Button size="sm" onClick={resource.reload}>重试</Button></p> : databases === null ? <p className="muted">当前连接暂不提供数据库列表，可手工填写。</p> : databases ? <>
            <SearchSelect label="选择模型数据库" value="" options={[...new Set(databases)].map(name => ({ value: name, label: name }))} disabled={disabled || !databases.length} placeholder="搜索并选择数据库" emptyMessage="没有匹配的数据库" onValueChange={name => {
                if (resource.data?.token !== readToken()) { refreshToken(value => value + 1); return; }
                if (databases.includes(name)) change(name);
            }} />
            {!databases.length && <p className="muted">没有可列出的数据库，仍可手工填写。</p>}
        </> : null}</>}
        {model.databaseName && <Button size="sm" variant="ghost" disabled={disabled} onClick={() => change('')}>使用连接默认库</Button>}
    </div>;
}
