import { useEffect, type RefObject } from 'react';
import type { ScreenSession } from '@w3d/screen-core';
import { readToken } from '../../../api/client';

const interval = 30_000;
export function useAutoSave(session: ScreenSession, enabled: boolean, actor: string, blocked: RefObject<{ pageBusy: boolean; pending: boolean; hasPendingDraft?: () => boolean }>, onSaved: (time: string) => void) {
    useEffect(() => {
        const initial = session.getSnapshot();
        let saving = initial.saveState === 'saving', revision = initial.draftRevision;
        return session.subscribe(() => {
            const snapshot = session.getSnapshot();
            if (saving && snapshot.saveState !== 'saving') {
                if (!snapshot.error && snapshot.draftRevision > revision && readToken() === actor) onSaved(new Date().toISOString());
                saving = false;
            }
            if (!saving && snapshot.saveState === 'saving') { saving = true; revision = snapshot.draftRevision; }
        });
    }, [session, actor, onSaved]);
    useEffect(() => {
        if (!enabled) return;
        const timer = window.setInterval(() => {
            const snapshot = session.getSnapshot();
            if (blocked.current.pageBusy || blocked.current.pending || blocked.current.hasPendingDraft?.() || readToken() !== actor || !snapshot.dirty || snapshot.committing || snapshot.agentExecuting || snapshot.saveState === 'saving' || snapshot.saveState === 'conflict') return;
            void session.save().catch(() => undefined);
        }, interval);
        return () => window.clearInterval(timer);
    }, [session, enabled, actor, blocked]);
}
