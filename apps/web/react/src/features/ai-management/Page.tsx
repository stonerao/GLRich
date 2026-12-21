import { Button, EmptyState, Spinner } from '@w3d/ui';
import { useResource } from '../data/useResource';
import { useOrganizationAuthority } from '../organization/authority';
import { fetchManagement } from './rules/api';
import { AIManagementWorkspace } from './Workspace';
export function AIManagementPage({ userId, allowed }: { userId: string; allowed: boolean }) {
    const resource = useResource(userId, signal => fetchManagement(signal), allowed);
    if (!allowed) return <EmptyState title="无权访问 AI 管理" description="需要平台管理权限。" />;
    if (resource.loading) return <Spinner showLabel label="读取 AI 管理配置" />;
    if (resource.error || !resource.data) return <EmptyState title="AI 管理配置读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} />;
    return <AIManagementWorkspace key={userId} initial={resource.data} userId={userId} allowed={allowed} />;
}
export function AIManagementRoute() { const { authority, permissions } = useOrganizationAuthority(); return permissions.loading ? <Spinner showLabel label="读取平台权限" /> : permissions.error ? <EmptyState title="平台权限读取失败" description={permissions.error} action={<Button onClick={permissions.reload}>重试</Button>} /> : <AIManagementPage userId={authority.userId} allowed={authority.ai} />; }
