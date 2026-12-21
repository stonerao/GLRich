import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Button, Dialog, DialogContent } from '@w3d/ui';
import type { W3DSession } from '../../core/index.js';

function sceneBusy(snapshot: ReturnType<W3DSession['getSnapshot']>) {
    return snapshot.saving || snapshot.applying || snapshot.agentExecuting;
}

export function needsSceneLeaveConfirmation(session: W3DSession | null) {
    const snapshot = session?.getSnapshot();
    return Boolean(snapshot && (snapshot.dirty || sceneBusy(snapshot)));
}

export async function saveCurrentScene(session: W3DSession, save: () => Promise<void>) {
    await save();
    if (needsSceneLeaveConfirmation(session)) throw Error('场景仍有未保存的修改或正在执行操作，请完成后重试');
}

export function SceneLeaveDialog({ session, save, proceed, cancel, reloading = false }: {
    session: W3DSession;
    save: () => Promise<void>;
    proceed: () => void;
    cancel: () => void;
    reloading?: boolean;
}) {
    const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
    const [saving, setSaving] = useState(false), [error, setError] = useState('');
    const active = useRef(false), requested = useRef(false);
    useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
    const busy = saving || sceneBusy(snapshot);
    const finish = async (persist: boolean) => {
        if (requested.current || sceneBusy(session.getSnapshot())) return;
        if (!persist) { proceed(); return; }
        requested.current = true; setSaving(true); setError('');
        try {
            await saveCurrentScene(session, save);
            if (active.current) proceed();
        } catch (reason) {
            if (active.current) setError(reason instanceof Error ? reason.message : '保存失败');
        } finally {
            requested.current = false;
            if (active.current) setSaving(false);
        }
    };
    return <Dialog open onOpenChange={open => { if (!open && !saving) cancel(); }}>
        <DialogContent
            title={reloading ? '重新加载三维场景' : '离开三维编辑器'}
            description={reloading ? '重新加载前可保存当前场景。' : '离开前可保存当前场景。'}
            onEscapeKeyDown={event => { if (saving) event.preventDefault(); }}
        >
            {busy && <p role="status">场景操作完成后可继续。</p>}
            {error && <p className="w3dr-error" role="alert">{error}</p>}
            <div className="w3dr-dialog-actions">
                <Button disabled={saving} onClick={cancel}>继续编辑</Button>
                <Button disabled={busy} onClick={() => { void finish(false); }}>放弃修改</Button>
                {session.canPersist() && <Button variant="primary" disabled={busy} onClick={() => { void finish(true); }}>保存后继续</Button>}
            </div>
        </DialogContent>
    </Dialog>;
}
