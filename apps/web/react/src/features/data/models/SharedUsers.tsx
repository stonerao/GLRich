import { useState } from 'react';
import { Button, CommitTextField, SearchSelect, Spinner } from '@w3d/ui';
import { fetchCollaboratorUsers } from '../../../api/collaborators';
import { readToken } from '../../../api/client';
import { useResource } from '../useResource';

export function SharedUsers({ ids, actor, disabled, change }: { ids: string[]; actor: { id: string } | null; disabled?: boolean; change: (ids: string[]) => void }) {
    const [, refreshToken] = useState(0);
    const token = readToken();
    const resource = useResource(actor?.id || '', async signal => {
        const ownedToken = readToken(), users = await fetchCollaboratorUsers(signal);
        if (readToken() !== ownedToken) throw Error('登录状态已变化，请重新读取用户列表');
        return { token: ownedToken, users };
    }, Boolean(actor?.id && token && !disabled), actor || undefined);
    const stale = Boolean(resource.data && resource.data.token !== token), users = !stale ? resource.data?.users || [] : [];
    const names = new Map(users.map(user => [user.id, user.extra && user.extra !== user.name ? user.name + ' (' + user.extra + ')' : user.name]));
    const options = users.filter(user => !ids.includes(user.id)).map(user => ({ value: user.id, label: names.get(user.id) || user.id }));
    return <div className="model-shared-users">
        {ids.length ? <ul aria-label="已选择的可读用户">{ids.map((id, index) => <li key={id + ':' + index}><span>{names.get(id) || '用户标识：' + id}</span>
            {!disabled && <Button size="sm" variant="ghost" aria-label={'移除可读用户 ' + (names.get(id) || id)} onClick={() => change(ids.filter(value => value !== id))}>移除</Button>}</li>)}</ul> : <p className="muted">尚未指定用户，所有者和超级管理员仍可访问。</p>}
        {!disabled && <>{resource.loading ? <Spinner label="读取可读用户" /> : resource.error || stale ? <div className="form-error" role="alert">{resource.error || '登录状态已变化，请重新读取用户列表'} <Button size="sm" onClick={resource.reload}>重试用户列表</Button></div> :
            <><SearchSelect label="添加可读用户" value="" options={options} disabled={!actor || !token || !options.length} placeholder="搜索并添加用户" emptyMessage="没有匹配的用户" onValueChange={id => { if (resource.data?.token !== readToken()) { refreshToken(value => value + 1); return; } if (users.some(user => user.id === id) && !ids.includes(id)) change([...ids, id]); }} />{resource.data && !options.length && <p className="muted">{users.length ? '已添加全部可选用户。' : '当前没有可选用户。'}</p>}</>}
            <details><summary>手动填写用户标识</summary><CommitTextField label="模型可读用户标识" value={ids.join(', ')} placeholder="多个用户标识使用逗号分隔" onValueCommit={value => change([...new Set(value.split(/[,，\n]/).map(item => item.trim()).filter(Boolean))])} /></details></>}
    </div>;
}
