import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import { useWorkspacePermission } from '../../../../app/permissions';
import { modelLibraryHref } from '../../models/source-navigation';
import { DraftGuard } from '../DraftGuard';
import { HttpSourceInformation } from './Sources';
import '../styles.css';

export function HttpSourceCreateRoute() {
    const navigate = useNavigate(), [params] = useSearchParams(), permission = useWorkspacePermission(), [work, setWork] = useState({ dirty: false, busy: false }), [savedId, setSavedId] = useState('');
    const guard = useCallback((dirty: boolean, busy: boolean) => setWork(before => before.dirty === dirty && before.busy === busy ? before : { dirty, busy }), []);
    const fromAccess = params.get('from') === 'dataaccess', sourceId = savedId || params.get(fromAccess ? 'source' : 'datasourceId') || '';
    const returnTo = fromAccess ? '/glrich/dataaccess?' + new URLSearchParams({ sourceType: 'http', ...(sourceId ? { source: sourceId } : {}) }) : modelLibraryHref('api', sourceId);
    const writable = permission.allows('datamanagement:manage');
    useEffect(() => {
        if (savedId && !permission.identityChanged) void navigate(returnTo, { replace: true });
    }, [navigate, savedId, returnTo, permission.identityChanged]);
    if (permission.identityChanged) return <EmptyState title="登录状态已变化" description={permission.error} />;
    return <main className="access-page"><header className="page-heading"><div><h1>创建 API 数据源</h1><p>创建可复用的 HTTP 来源，供多个数据集使用。</p></div><Button disabled={work.busy || Boolean(savedId)} onClick={() => void navigate(returnTo, { replace: true })}>取消</Button></header>
        <section className="access-section" aria-label="API 数据源信息">{savedId ? <Spinner label="正在返回来源列表" /> : <HttpSourceInformation writable={writable} guard={guard} saved={setSavedId} nameMinLength={2} nameMaxLength={50} remarkMaxLength={200} />}
            {permission.loading ? <p role="status">正在读取数据管理权限…</p> : permission.error ? <p role="alert">权限读取失败：{permission.error} <Button size="sm" onClick={permission.retry}>重试</Button></p> : !writable && <p role="status">当前账号没有创建数据源的权限。</p>}
        </section><DraftGuard dirty={!savedId && work.dirty} busy={!savedId && work.busy} />
    </main>;
}
