import { useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useAction, useResource } from '../data/useResource';
import { customAccountRequest, fetchCustomVersions, rollbackCustomComponent } from './api';
import { CustomPreview } from './Preview';
import { canEditCustom, type CustomAuthority } from './permissions';
import { hashCustomState, type CustomComponent, type CustomVersion } from './source';

export function CustomVersions({ component, authority, close, changed }: { component: CustomComponent; authority: CustomAuthority; close: () => void; changed: (value: CustomComponent) => void }) {
    const [selected, select] = useState<CustomVersion | null>(null), [confirm, setConfirm] = useState<CustomVersion | null>(null), [actor] = useState(readToken), versions = useResource(component.id, signal => fetchCustomVersions(component.id, signal)), action = useAction();
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent className="custom-library-versions" title={component.name + ' · 版本记录'} description="回滚会将所选版本恢复为服务端草稿，画布组件库继续使用最后发布版本；再次发布后才更新。">
        <div className="custom-version-layout"><section>{versions.loading ? <Spinner label="读取组件版本" /> : versions.error ? <EmptyState title="版本读取失败" description={versions.error} action={<Button onClick={versions.reload}>重试</Button>} /> : !versions.data?.length ? <EmptyState title="尚无发布版本" description="发布组件后会生成版本快照。" /> : versions.data.map(version => <article className="custom-version-row" key={version.id}><div><strong>v{version.version}</strong><small>{new Date(version.createdAt).toLocaleString('zh-CN')}</small></div><Button size="sm" onClick={() => select(version)}>预览 v{version.version}</Button><Button size="sm" disabled={action.busy || !canEditCustom(authority, component)} onClick={() => setConfirm(version)}>恢复 v{version.version} 为草稿</Button></article>)}</section>
            {selected && <CustomPreview source={selected} name={(selected.name ?? component.name) + ' v' + selected.version} />}</div>
        {confirm && <div className="custom-version-confirm"><p>将 v{confirm.version} 恢复为草稿？当前服务端未发布的源码会被替换。</p><div className="custom-library-actions"><Button disabled={action.busy} onClick={() => setConfirm(null)}>取消回滚</Button><Button variant="primary" disabled={action.busy || !canEditCustom(authority, component)} onClick={() => { void action.run(async () => {
            const expectedStateHash = await hashCustomState(component);
            return customAccountRequest(actor, () => rollbackCustomComponent(component.id, confirm.version, expectedStateHash));
        }, value => { changed(value); setConfirm(null); close(); }); }}>确认恢复为草稿</Button></div></div>}
        {action.error && <p role="alert" className="form-error">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={close}>关闭版本记录</Button></div>
    </DialogContent></Dialog>;
}
