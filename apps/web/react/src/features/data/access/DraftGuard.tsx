import { useCallback } from 'react';
import { useBeforeUnload, useBlocker } from 'react-router-dom';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import { useScreenNavigationGuard, useStagedDraftRegistration } from '../../../editors/screen/plan/points/navigation';

type DraftGuardProps = { dirty: boolean; busy: boolean; pending?: () => boolean; discard?: () => void };

export function DraftGuard({ dirty, busy, pending, discard }: DraftGuardProps) {
    const screen = useScreenNavigationGuard();
    return screen ? <EmbeddedDraftGuard dirty={dirty} busy={busy} pending={pending} discard={discard} /> : <StandaloneDraftGuard dirty={dirty} busy={busy} pending={pending} discard={discard} />;
}

function EmbeddedDraftGuard({ dirty, busy, pending, discard }: DraftGuardProps) {
    useStagedDraftRegistration(() => dirty || Boolean(pending?.()), discard || (() => {}), busy);
    return null;
}

function StandaloneDraftGuard({ dirty, busy, pending, discard }: DraftGuardProps) {
    const blocker = useBlocker(({ currentLocation, nextLocation }) => (dirty || busy || Boolean(pending?.())) && currentLocation.pathname + currentLocation.search !== nextLocation.pathname + nextLocation.search);
    useBeforeUnload(useCallback(event => { if (dirty || busy || pending?.()) { event.preventDefault(); event.returnValue = ''; } }, [dirty, busy, pending]));
    return blocker.state === 'blocked' && <Dialog open onOpenChange={open => { if (!open && !busy) blocker.reset(); }}><DialogContent title="离开未保存的配置？" description="离开将放弃当前草稿。"><p>{busy ? '操作正在进行，请等待服务端回执。' : '可以继续编辑并保存，或放弃修改后离开。'}</p><div className="dialog-actions"><Button disabled={busy} onClick={() => blocker.reset()}>继续编辑</Button><Button variant="danger" disabled={busy} onClick={() => { discard?.(); blocker.proceed(); }}>放弃并离开</Button></div></DialogContent></Dialog>;
}
