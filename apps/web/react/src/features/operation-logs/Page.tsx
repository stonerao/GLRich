import { useState } from 'react';
import { Button, EmptyState, Select, Spinner } from '@w3d/ui';
import { useAuth } from '../../app/auth';
import { requestData } from '../../api/client';
import { permissionCodes } from '../organization/authority';
import type { Permission } from '../organization/api';
import { useResource } from '../data/useResource';
import { fetchOperationLogs } from './api';
import { LogFilterForm } from './Filters';
import { LogDetail } from './Detail';
import { actionLabel, emptyFilters, formatTime, logQuery, moduleLabel, type OperationLog } from './model';
import './style.css';

export function OperationLogPage({ userId, allowed }: { userId: string; allowed: boolean }) {
    const [query, setQuery] = useState(() => ({ filters: emptyFilters(), page: 1, size: 20 })), [detail, setDetail] = useState<OperationLog | null>(null), params = logQuery(query.filters, query.page, query.size), resource = useResource(userId + ':' + JSON.stringify(params), signal => fetchOperationLogs(params, signal), allowed), data = resource.data, total = data?.total ?? 0, pages = Math.max(1, data?.pages ?? 1);
    if (!allowed) return <EmptyState title="无权访问使用日志" description="需要使用日志管理权限。" />;
    return <main className="operation-log-page workspace-list-page workspace-agent-clearance" aria-label="使用日志"><LogFilterForm busy={resource.loading} refresh={resource.reload} search={filters => { setQuery(before => ({ ...before, filters, page: 1 })); resource.reload(); }} />
        {resource.loading ? <Spinner showLabel label="读取使用日志" /> : resource.error ? <EmptyState title="使用日志读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} /> : !data?.records.length ? <EmptyState title="暂无匹配的日志" description="调整筛选条件，或重置后重新查询。" /> : <div className="operation-log-table-wrap"><table><thead><tr>{['时间', '用户', '模块', '动作', '描述', '路径', '结果', '耗时', '操作'].map(name => <th key={name} scope="col">{name}</th>)}</tr></thead><tbody>{data.records.map(item => <tr key={item.id}><td className="operation-log-time">{formatTime(item.createdAt)}</td><td>{item.username || '—'}</td><td>{moduleLabel(item.module)}</td><td>{actionLabel(item.action)}</td><td>{item.description}</td><td className="operation-log-path" title={item.method + ' ' + item.path}><span>{item.method} {item.path}</span></td><td><span className="operation-log-result" data-success={Boolean(item.success)}>{item.success ? '成功' : '失败'}</span></td><td className="operation-log-duration">{item.durationMs} ms</td><td><Button size="sm" aria-label={'日志详情 ' + item.id} onClick={() => setDetail(item)}>详情</Button></td></tr>)}</tbody></table></div>}
        <footer className="workspace-list-pagination"><span>共 {total} 条记录</span><div><Select label="日志每页记录数" value={String(query.size)} disabled={resource.loading} options={[10, 20, 50, 100].map(n => ({ value: String(n), label: n + ' 条 / 页' }))} onValueChange={value => setQuery(before => ({ ...before, page: 1, size: Number(value) }))} /><Button disabled={resource.loading || query.page <= 1} onClick={() => setQuery(before => ({ ...before, page: before.page - 1 }))}>上一页</Button><span>{query.page} / {pages}</span><Button disabled={resource.loading || query.page >= pages} onClick={() => setQuery(before => ({ ...before, page: before.page + 1 }))}>下一页</Button></div></footer>{detail && <LogDetail value={detail} close={() => setDetail(null)} />}
    </main>;
}
export function OperationLogRoute() {
    const { user } = useAuth(), admin = user?.isSuperAdmin === true || user?.isSuperAdmin === 1, permissions = useResource('operation-log:' + user?.id, signal => requestData<Permission[]>('/organization/role/userPermissions', { params: { userId: user?.id }, signal }), Boolean(user) && !admin);
    return permissions.loading ? <Spinner showLabel label="读取日志权限" /> : permissions.error ? <EmptyState title="日志权限读取失败" description={permissions.error} action={<Button onClick={permissions.reload}>重试</Button>} /> : <OperationLogPage key={user?.id} userId={user?.id || ''} allowed={admin || permissionCodes(permissions.data || []).has('operationLog:manage')} />;
}
