import { useState } from 'react';
import { Button, Checkbox, Dialog, DialogContent, EmptyState, FormField, Input, Spinner, Switch, Textarea } from '@w3d/ui';
import { useAction, useResource } from '../data/useResource';
import { fetchPermissions, saveRole, type Permission, type Role, type RoleInput } from './api';
import { assertActor } from './authority';

export const permissionIds = (nodes: Permission[]): string[] => nodes.flatMap(node => [node.id, ...permissionIds(node.children || [])]);
export function togglePermission(nodes: Permission[], selected: string[], id: string, checked: boolean): string[] {
    const next = new Set(selected);
    function visit(list: Permission[]): boolean { let found = false; for (const node of list) { if (node.id === id) { for (const key of permissionIds([node])) { if (checked) next.add(key); else next.delete(key); } found = true; } else if (visit(node.children || [])) { const children = permissionIds(node.children || []); if (checked && children.every(key => next.has(key))) next.add(node.id); else next.delete(node.id); found = true; } } return found; }
    visit(nodes); return [...next];
}
export function PermissionTree({ nodes, selected, change }: { nodes: Permission[]; selected: string[]; change: (id: string, checked: boolean) => void }) {
    return <ul className="organization-permission-tree">{nodes.map(node => { const descendants = permissionIds(node.children || []), mixed = descendants.some(id => selected.includes(id)) && !descendants.every(id => selected.includes(id)); return <li key={node.id}><label><Checkbox aria-label={'权限 ' + node.permissionName} checked={mixed ? 'indeterminate' : selected.includes(node.id)} onCheckedChange={checked => change(node.id, checked === true)} /><span>{node.permissionName}<small>{node.permissionCode}</small></span></label>{node.children?.length ? <PermissionTree nodes={node.children} selected={selected} change={change} /> : null}</li>; })}</ul>;
}
export function RoleEditor({ role, actor, allowed, close, complete }: {
    role?: Role; actor: string; allowed: boolean; close: () => void; complete: () => void;
}) {
    const [form, setForm] = useState<RoleInput>({
        roleName: role?.roleName || '', roleCode: role?.roleCode || '', description: role?.description || '',
        status: role?.status ?? 1, permissionIds: role?.permissionIds || []
    });
    const [discard, setDiscard] = useState(false), [initial] = useState(() => JSON.stringify(form));
    const tree = useResource('organization-permission-tree', async signal => {
        assertActor(actor, allowed);
        const nodes = await fetchPermissions(signal);
        assertActor(actor, allowed);
        return nodes;
    }, allowed);
    const action = useAction(), dirty = JSON.stringify(form) !== initial;
    const requestClose = () => { if (!action.busy) { if (dirty) setDiscard(true); else close(); } };
    const roleName = form.roleName.trim(), roleCode = form.roleCode.trim();
    const canSave = allowed && Boolean(tree.data) && Boolean(roleName) && Boolean(roleCode);
    const save = () => {
        if (!canSave) return;
        void action.run(async () => {
            assertActor(actor, allowed);
            await saveRole({ ...form, roleName, roleCode }, role?.id);
            assertActor(actor, allowed);
        }, () => { complete(); close(); });
    };
    return <><Dialog open onOpenChange={open => { if (!open) requestClose(); }}><DialogContent className="organization-editor" title={role ? '编辑角色' : '新增角色'} description="配置角色名称、状态及可访问的功能权限。"><form onSubmit={event => { event.preventDefault(); save(); }}><fieldset disabled={!allowed || action.busy}>
        <div className="organization-form-grid"><FormField label="角色名称">{props => <Input {...props} required maxLength={100} value={form.roleName} onChange={event => setForm(before => ({ ...before, roleName: event.target.value }))} />}</FormField><FormField label="角色编码">{props => <Input {...props} required maxLength={100} value={form.roleCode} onChange={event => setForm(before => ({ ...before, roleCode: event.target.value }))} />}</FormField></div><FormField label="描述">{props => <Textarea {...props} rows={2} value={form.description} onChange={event => setForm(before => ({ ...before, description: event.target.value }))} />}</FormField><FormField label="启用角色">{props => <Switch {...props} aria-label="启用角色" disabled={role?.isSystem === 1} checked={form.status === 1} onCheckedChange={checked => setForm(before => ({ ...before, status: checked ? 1 : 0 }))} />}</FormField>
        <section className="organization-permissions" aria-label="角色权限树"><h3>功能权限 <small>已选 {form.permissionIds.length} 项</small></h3>{tree.loading ? <Spinner label="读取权限树" /> : tree.error ? <EmptyState title="权限读取失败" description={tree.error} action={<Button onClick={tree.reload}>重试权限</Button>} /> : !tree.data?.length ? <EmptyState title="暂无权限数据" /> : <PermissionTree nodes={tree.data} selected={form.permissionIds} change={(id, checked) => setForm(before => ({ ...before, permissionIds: togglePermission(tree.data!, before.permissionIds, id, checked) }))} />}</section>
        </fieldset>{action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={requestClose}>取消</Button><Button type="submit" variant="primary" disabled={!canSave || action.busy}>保存角色</Button></div></form></DialogContent></Dialog>{discard && <Dialog open onOpenChange={setDiscard}><DialogContent title="放弃角色修改？" description="尚未保存的权限和角色配置将被放弃。"><div className="dialog-actions"><Button onClick={() => setDiscard(false)}>继续编辑</Button><Button variant="danger" onClick={close}>放弃修改</Button></div></DialogContent></Dialog>}</>;
}
