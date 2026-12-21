import type { W3DSession } from '../../core/index.js';
import type { W3DRuntime } from '../../runtime/scene.js';

export function snapshotTrends(session: W3DSession, runtime: W3DRuntime | null) {
    const document = session.getSnapshot().document;
    return runtime ? { ...document, trendState: runtime.getTrends().serialize() } : document;
}

export function checkpointTrends(session: W3DSession, runtime: W3DRuntime) {
    const trends = runtime.getTrends();
    session.execute({
        type: 'update_trend_state',
        state: trends.serialize(),
        expectedState: session.getSnapshot().document.trendState
    });
    trends.acceptAuthorState(session.getSnapshot().document.trendState);
}
export function editTrends(session: W3DSession, runtime: W3DRuntime, action: () => void) {
    session.assertWritable();
    const trends = runtime.getTrends(),
        before = trends.serialize();
    try {
        action();
        checkpointTrends(session, runtime);
    } catch (reason) {
        trends.adopt(before);
        trends.acceptAuthorState(session.getSnapshot().document.trendState);
        throw reason;
    }
}
