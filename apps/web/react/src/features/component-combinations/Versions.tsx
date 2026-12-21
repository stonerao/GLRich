import { useState } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useAction, useResource } from '../data/useResource';
import { assertActor } from '../organization/authority';
import { fetchCombinationVersions, rollbackCombination, type ComponentCombination, type CombinationVersion } from './api';
import { CombinationPreview } from './Preview';

export function CombinationVersions({ value, allowed, close, saved }: { value: ComponentCombination; allowed: boolean; close: () => void; saved: (value: ComponentCombination) => void }) {
    const [actor] = useState(readToken), [page, setPage] = useState(1), [preview, setPreview] = useState<CombinationVersion | null>(null), [confirm, setConfirm] = useState<CombinationVersion | null>(null);
    const versions = useResource(value.id + ':' + actor, signal => fetchCombinationVersions(value.id, signal)), action = useAction();
    const pages = Math.max(1, Math.ceil((versions.data?.length || 0) / 8)), at = Math.min(page, pages);
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={value.name + ' · 版本记录'} description="发布时形成独立版本。回滚恢复为草稿，再次发布后更新可用组合。" className="combination-version-dialog">
        {versions.loading ? <Spinner label="读取组合版本" /> : versions.error ? <EmptyState title="版本读取失败" description={versions.error} action={<Button onClick={versions.reload}>重试</Button>} /> : !versions.data?.length ? <EmptyState title="尚无发布版本" /> : <>
            <table className="combination-table"><thead><tr><th>版本</th><th>组件数</th><th>发布时间</th><th>操作</th></tr></thead><tbody>{versions.data.slice((at - 1) * 8, at * 8).map(version => <tr key={version.id}>
                <td>v{version.version}</td><td>{version.definition.components.length}</td><td>{new Date(version.createdAt).toLocaleString('zh-CN')}</td><td><div className="combination-actions"><Button size="sm" onClick={() => setPreview(version)}>预览 v{version.version}</Button><Button size="sm" disabled={action.busy || !allowed} onClick={() => setConfirm(version)}>回滚 v{version.version}</Button></div></td>
            </tr>)}</tbody></table><nav className="combination-pagination" aria-label="版本分页"><Button size="sm" disabled={at === 1} onClick={() => setPage(at - 1)}>上一页</Button><span>{at} / {pages}</span><Button size="sm" disabled={at === pages} onClick={() => setPage(at + 1)}>下一页</Button></nav>
        </>}
        {preview && <CombinationPreview definition={preview.definition} name={(preview.name ?? value.name) + ' v' + preview.version} />}
        {confirm && <section className="combination-confirm"><p>将 v{confirm.version} 恢复为草稿？当前未发布的定义会被替换。</p><div className="combination-actions"><Button disabled={action.busy} onClick={() => setConfirm(null)}>取消回滚</Button><Button variant="primary" disabled={action.busy || !allowed} onClick={() => { void action.run(async () => {
            assertActor(actor, allowed);
            const result = await rollbackCombination(value.id, confirm.version, value.revisionToken);
            assertActor(actor, allowed);
            return result;
        }, result => { saved(result); close(); }); }}>确认回滚为草稿</Button></div></section>}
        {action.error && <p className="form-error" role="alert">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={close}>关闭版本记录</Button></div>
    </DialogContent></Dialog>;
}
