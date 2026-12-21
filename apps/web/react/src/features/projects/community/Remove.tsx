import { useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, Spinner } from '@w3d/ui';
import { ApiError, readToken } from '../../../api/client';
import { removeCommunity, type CommunityItem } from '../../../api/project-community';
import { useAction } from '../../data/useResource';

export function CommunityRemove({ item, close, changed }: { item: CommunityItem; close(): void; changed(): void }) {
    const action = useAction(), token = useRef(readToken()), [uncertain, setUncertain] = useState(false);
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void action.run(async () => {
            if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开管理窗口');
            try {
                const result = await removeCommunity(item.id);
                if (token.current !== readToken() || result?.success !== true) { setUncertain(true); throw Error('下架结果尚未确认，请刷新社区列表'); }
            } catch (reason) {
                if (reason instanceof ApiError && (reason.status === 0 || reason.status >= 500)) setUncertain(true);
                throw reason;
            }
        }, () => { changed(); close(); });
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title="下架社区作品" description="下架后其他用户将不能继续浏览和复制，已有项目副本不受影响。">
        <form onSubmit={submit}><p>确定下架「{item.title}」？</p>{action.error && <p role="alert" className="form-error">{action.error}</p>}
            {uncertain && <p role="status">请先刷新列表核对下架结果。</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button>{uncertain ? <Button onClick={() => { changed(); close(); }}>刷新列表</Button> : <Button type="submit" variant="danger" disabled={action.busy || !item.canManage}>{action.busy && <Spinner />}确认下架</Button>}</div>
        </form>
    </DialogContent></Dialog>;
}
