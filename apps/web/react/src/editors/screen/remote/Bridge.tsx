import { useLayoutEffect } from 'react';
import { usePageControlContext } from '../data/provider';
import type { DemoRole } from './transport';
import type { RemotePageSession } from './session';

export function RemotePageBridge({
    demo,
    pageUid,
    role
}: {
    demo: RemotePageSession;
    pageUid: string;
    role: DemoRole;
}) {
    const context = usePageControlContext(),
        scope = context?.scope,
        document = context?.document;
    useLayoutEffect(() => {
        if (!scope || !document) return;
        const lease = demo.attachPage(pageUid, scope.events, document, role);
        const releaseScriptBridge = scope.events.acquireRemote(lease.bridge);
        const target = window as unknown as { __remoteControlService__?: unknown },
            previous = target.__remoteControlService__;
        target.__remoteControlService__ = lease.bridge;
        return () => {
            releaseScriptBridge();
            lease.dispose();
            if (target.__remoteControlService__ === lease.bridge) target.__remoteControlService__ = previous;
        };
    }, [demo, scope, document, pageUid, role]);
    return null;
}
