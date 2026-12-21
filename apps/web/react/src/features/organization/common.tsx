import { useState, type ReactNode } from 'react';
import { Button, Dialog, DialogContent, Select } from '@w3d/ui';
import { readToken } from '../../api/client';
import { useAction } from '../data/useResource';
import { assertActor } from './authority';

export const statusOptions = [{ value: 'all', label: '全部状态' }, { value: '1', label: '已启用' }, { value: '0', label: '已停用' }];
export function Pager({ page, size, total, busy, change }: { page: number; size: number; total: number; busy: boolean; change: (page: number, size: number) => void }) {
    return <footer className="workspace-list-pagination"><span>共 {total} 条记录</span><div><Select label="每页记录数" value={String(size)} options={[10, 20, 50].map(n => ({ value: String(n), label: n + ' 条 / 页' }))} disabled={busy} onValueChange={value => change(1, Number(value))} /><Button size="sm" disabled={busy || page <= 1} onClick={() => change(page - 1, size)}>上一页</Button><span>{page} / {Math.max(1, Math.ceil(total / size))}</span><Button size="sm" disabled={busy || page * size >= total} onClick={() => change(page + 1, size)}>下一页</Button></div></footer>;
}
export function ConfirmAction({ title, description, actor, allowed, execute, close, complete }: {
    title: string; description: ReactNode; actor?: string; allowed: boolean;
    execute: () => Promise<unknown>; close: () => void; complete: () => void;
}) {
    const action = useAction();
    const [owner] = useState(() => actor ?? readToken());
    const confirm = () => {
        void action.run(async () => {
            assertActor(owner, allowed);
            await execute();
            assertActor(owner, allowed);
        }, () => { complete(); close(); });
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}>
        <DialogContent title={title} description={description}>
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
            <div className="dialog-actions">
                <Button disabled={action.busy} onClick={close}>取消</Button>
                <Button variant="danger" disabled={!allowed || action.busy} onClick={confirm}>确认{title}</Button>
            </div>
        </DialogContent>
    </Dialog>;
}
