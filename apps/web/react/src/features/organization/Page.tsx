import { useState } from 'react';
import { Button, EmptyState, Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import { useAuth } from '../../app/auth';
import { useWorkspacePermission } from '../../app/permissions';
import type { OrganizationAuthority } from './authority';
import { Users } from './Users';
import { Roles } from './Roles';
import { AIModelPanel } from '../ai-management/models/Panel';
import './style.css';

function OrganizationPage({ authority, tab, setTab, refreshPermissions, refreshAccount }: {
    authority: OrganizationAuthority;
    tab: string;
    setTab: (tab: string) => void;
    refreshPermissions: () => void;
    refreshAccount: () => void;
}) {
    const { users, roles, ai } = authority;
    const available = [users && 'users', roles && 'roles', ai && 'ai-model'].filter(Boolean);
    if (!available.length) return <EmptyState title="无权访问平台管理" description="请联系管理员分配相应管理权限。" />;
    const value = available.includes(tab) ? tab : String(available[0]);
    return <main className="organization-page workspace-list-page" aria-label="平台管理">
        <Tabs value={value} onValueChange={setTab}>
            <TabsList aria-label="平台管理分类">
                {users && <TabsTrigger value="users">用户管理</TabsTrigger>}
                {roles && <TabsTrigger value="roles">角色权限管理</TabsTrigger>}
                {ai && <TabsTrigger value="ai-model">AI 模型管理</TabsTrigger>}
            </TabsList>
            {users && <TabsContent value="users"><Users authority={authority} refreshPermissions={refreshPermissions} refreshAccount={refreshAccount} /></TabsContent>}
            {roles && <TabsContent value="roles"><Roles authority={authority} refreshPermissions={refreshPermissions} /></TabsContent>}
            {ai && <TabsContent value="ai-model" forceMount hidden={value !== 'ai-model'}><AIModelPanel userId={authority.userId} allowed={ai} /></TabsContent>}
        </Tabs>
    </main>;
}

export function OrganizationRoute() {
    const { user, retry: refreshAccount } = useAuth();
    const permission = useWorkspacePermission();
    const [tab, setTab] = useState('');
    if (permission.identityChanged) return <EmptyState title="登录状态已变化" description={permission.error}
        action={<Button onClick={() => window.location.reload()}>重新载入工作台</Button>} />;
    if (permission.loading) return <Spinner showLabel label="读取平台权限" />;
    if (permission.error) return <EmptyState title="平台权限读取失败" description={permission.error}
        action={<Button onClick={permission.retry}>重试</Button>} />;
    const authority: OrganizationAuthority = {
        userId: user?.id || '',
        actor: permission.actor,
        admin: user?.isSuperAdmin === true || user?.isSuperAdmin === 1,
        users: permission.allows('organization:user'),
        roles: permission.allows('organization:role'),
        ai: permission.allows('platform:manage')
    };
    return <OrganizationPage authority={authority} tab={tab} setTab={setTab}
        refreshPermissions={permission.retry} refreshAccount={refreshAccount} />;
}
