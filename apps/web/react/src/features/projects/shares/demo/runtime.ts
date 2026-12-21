import { sendPublicDemoCommand } from '../../../../api/public-shares';
import {
    createRemotePageSession,
    type RemotePageSession
} from '../../../../editors/screen/remote/session';
import type { DemoIdentity } from './transport';

export { demoIdleTimeout } from '../../../../editors/screen/remote/session';

export function createShareDemo(
    options: DemoIdentity & {
        pages: { pageUid: string; pageName: string }[];
        currentPage: () => string;
        navigate: (uid: string) => void;
    }
) {
    return createRemotePageSession({
        ...options,
        kind: 'share',
        pages: () => options.pages,
        send: (payload, signal) =>
            sendPublicDemoCommand(options.shareCode, options.token, payload, signal)
    });
}

export type ShareDemo = RemotePageSession;
