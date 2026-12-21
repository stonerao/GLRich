import { useEffect, useRef, useState } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { Badge, Button, Dialog, DialogContent, EmptyState, FieldRow, Input, Spinner } from '@w3d/ui';
import { readToken } from '../../../../api/client';
import type { AccessResult } from '../../../../api/data-access';
import { executeReceivedAccess, fetchReceivedAccesses, type ReceivedAccess } from '../../../../api/received-access';
import { ParameterValue } from '../../models/Parameters';
import { useResource } from '../../useResource';
import { ResultView } from '../Results';

function ReceivedDetail({ access, token, back }: { access: ReceivedAccess; token: string; back: () => void }) {
    const [values, setValues] = useState<DataRecord>({}), [result, setResult] = useState<AccessResult | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false);
    const controller = useRef<AbortController | null>(null);
    useEffect(() => () => controller.current?.abort(), []);
    const run = async () => {
        if (readToken() !== token) { setResult(null); setError('登录状态已变化，请重新打开收到的分享'); return; }
        controller.current?.abort();
        const owned = new AbortController(); controller.current = owned; setBusy(true); setError(''); setResult(null);
        try {
            const data = await executeReceivedAccess(access.id, values, owned.signal);
            if (owned.signal.aborted) return;
            if (readToken() !== token) { setError('登录状态已变化，请重新打开收到的分享'); return; }
            setResult(data);
        } catch (reason) {
            if (!owned.signal.aborted) setError(readToken() !== token ? '登录状态已变化，请重新打开收到的分享' : reason instanceof Error ? reason.message : '执行失败');
        } finally { if (!owned.signal.aborted) setBusy(false); }
    };
    return <section className="access-section"><div className="section-heading"><div><h2>{access.name}</h2><p className="muted">{access.mode === 'pipeline' ? '管道接入' : access.sourceType === 'http' ? 'HTTP 接入' : access.mode === 'sql' ? 'SQL 读取接入' : '数据表接入'}{access.methods.length ? ' · HTTP ' + access.methods.join('、') : ''}</p></div><div className="access-actions"><Button onClick={back}>返回列表</Button><Button variant="primary" disabled={busy || access.status !== 1} onClick={() => { void run(); }}>{busy && <Spinner />}执行接入</Button></div></div>
        <p className="muted">未设置的参数按接入所有者的配置处理。{access.methods.some(method => method !== 'GET') ? '执行将按上述方法发送请求。' : ''}</p>
        <div className="access-preview-parameters">{access.parameters.map(parameter => <FieldRow key={parameter.name} label={parameter.name + (parameter.required ? ' *' : '')} hint={parameter.description}>
            <ParameterValue label={parameter.name + '参数值'} type={parameter.type} value={values[parameter.name]} disabled={busy} change={value => { setResult(null); setError(''); setValues(before => ({ ...before, [parameter.name]: value })); }} />
            {Object.hasOwn(values, parameter.name) && <Button size="sm" variant="ghost" disabled={busy} onClick={() => { setResult(null); setError(''); setValues(before => Object.fromEntries(Object.entries(before).filter(([name]) => name !== parameter.name))); }}>清除参数值</Button>}
        </FieldRow>)}</div>
        {error && <p className="form-error" role="alert">{error}</p>}{result ? <ResultView result={result} /> : busy ? <div className="list-loading"><Spinner label="执行共享接入" /></div> : <EmptyState title="执行后查看结果" />}
    </section>;
}

export function ReceivedAccesses({ actor, close }: { actor: { id: string } | null; close: () => void }) {
    const [identity] = useState(() => ({ id: actor?.id || '', token: readToken() })), [, refreshIdentity] = useState(0), [search, setSearch] = useState(''), [selected, setSelected] = useState<ReceivedAccess | null>(null);
    const valid = Boolean(identity.id && identity.token && actor?.id === identity.id && readToken() === identity.token);
    useEffect(() => { const changed = () => refreshIdentity(value => value + 1); window.addEventListener('storage', changed); return () => window.removeEventListener('storage', changed); }, []);
    const resource = useResource(identity.id + ':' + identity.token, async signal => {
        const data = await fetchReceivedAccesses(signal);
        if (readToken() !== identity.token) throw Error('登录状态已变化，请重新打开收到的分享');
        return data;
    }, valid);
    const items = (resource.data || []).filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()));
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="收到的数据接入" description="执行其他用户分享的已保存接入。" className="access-wide-dialog">
        {!valid ? <EmptyState title="登录状态已变化" description="请关闭窗口后重新打开。" /> : selected ? <ReceivedDetail key={selected.id} access={selected} token={identity.token} back={() => { setSelected(null); resource.reload(); }} /> : <>
            <div className="access-filter-bar"><Input aria-label="搜索收到的数据接入" placeholder="搜索接入名称" value={search} onChange={event => setSearch(event.target.value)} /><Button disabled={resource.loading} onClick={resource.reload}>刷新</Button></div>
            {resource.loading ? <div className="list-loading"><Spinner label="读取收到的接入" /></div> : resource.error ? <EmptyState title="分享列表读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} /> : !items.length ? <EmptyState title={search ? '没有匹配的接入' : '尚未收到数据接入'} /> : <div className="access-table-scroll"><table className="project-table"><thead><tr><th>接入名称</th><th>类型</th><th>状态</th><th>操作</th></tr></thead><tbody>{items.map(item => <tr key={item.id}><td>{item.name}</td><td>{item.mode === 'pipeline' ? '管道' : item.sourceType === 'http' ? 'HTTP' : item.mode === 'sql' ? 'SQL' : '数据表'}{item.methods.length ? ' · ' + item.methods.join('、') : ''}</td><td><Badge tone={item.status === 1 ? 'success' : 'neutral'}>{item.status === 1 ? '已启用' : '已停用'}</Badge></td><td><Button size="sm" disabled={item.status !== 1} onClick={() => setSelected(item)}>查看并执行</Button></td></tr>)}</tbody></table></div>}
        </>}
    </DialogContent></Dialog>;
}
