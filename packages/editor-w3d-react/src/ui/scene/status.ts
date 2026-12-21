import type { W3DRuntime } from '../../runtime/scene.js';
import { asRecord } from '../../core/index.js';
import { observeModelLoading, type ModelLoadingSummary } from './progress.js';

interface ComponentFailure { ref: string; type: string; message: string; retryable: boolean }
export interface SceneLoadStatus { loading: boolean; error: string; phase?: string; models?: ModelLoadingSummary; failures?: ComponentFailure[] }
export const sameSceneLoadStatus = (a: SceneLoadStatus, b: SceneLoadStatus) => a.loading === b.loading && a.error === b.error && a.phase === b.phase && a.models === b.models && a.failures === b.failures;
const messageOf = (reason: unknown) => reason instanceof Error ? reason.message : String(asRecord(reason).message || reason || '场景加载失败');
function failedComponents(runtime: W3DRuntime, reason: unknown) {
    const pending = asRecord(reason).pendingComponents;
    const snapshot = runtime.getScene()?.getRuntimeService('readiness').getSnapshot();
    const records: { ref: string; type: string; message?: string; error?: string }[] = snapshot?.components ?? [];
    const failures: typeof records = Array.isArray(pending) ? pending : records.filter(row => row.error);
    return failures.map(({ ref, type, message, error }) => ({
        ref, type, message: error || message || messageOf(reason),
        retryable: type === 'ModelLoader' && runtime.canRetryModel(ref),
    }));
}
export function observeSceneStatus(runtime: W3DRuntime, report: (status: SceneLoadStatus) => void) {
    let active = true, generation = 0, waiting = true, failed = false;
    let onReady: (() => void) | undefined;
    let state: SceneLoadStatus = { loading: true, error: '' }, models: ModelLoadingSummary | undefined, phase: string | undefined;
    const publish = (next = state) => { state = next; if (active) report({ ...state, ...(state.loading && phase ? { phase } : {}), ...(models?.count ? { models } : {}) }); };
    const offModels = observeModelLoading(runtime, value => { models = value; publish(); });
    const fail = (reason: unknown) => {
        if (!active) return;
        failed = true; waiting = false;
        publish({ loading: false, error: messageOf(reason), failures: failedComponents(runtime, reason) });
    };
    const run = (work: () => Promise<unknown>, ready?: () => void) => {
        const ticket = ++generation;
        onReady = ready; waiting = true; failed = false; publish({ loading: true, error: '' });
        void Promise.resolve().then(() => {
            if (active && ticket === generation) return work();
        }).then(() => {
            if (active && ticket === generation) { waiting = false; publish({ loading: false, error: '' }); ready?.(); }
        }).catch((reason: unknown) => { if (active && ticket === generation) fail(reason); });
    };
    const retryModel = (ref: string) => {
        if (!active || waiting || !state.failures?.some(item => item.retryable && item.ref === ref)) return;
        run(() => runtime.retryModel(ref), onReady);
    };
    const unsubscribe = runtime.getScene()?.getRuntimeService('readiness')?.subscribe((snapshot: { state: string; phase: string; renderReady: boolean; error: unknown }) => {
        if (!active || snapshot.state === 'cancelled') return;
        const phaseChanged = phase !== snapshot.phase;
        phase = snapshot.phase;
        if (waiting) { if (phaseChanged) publish(); return; }
        if (failed) {
            if (snapshot.error) { fail(snapshot.error); return; }
            if (!snapshot.renderReady) return;
            // 超时后下载可能自行完成，仍需补齐首次运行准备及宿主的完成回调。
            const pending = state.failures?.find(item => item.retryable);
            if (pending) { retryModel(pending.ref); return; }
            failed = false;
        }
        if (snapshot.error) fail(snapshot.error);
        else publish({ loading: !snapshot.renderReady, error: '' });
    });
    return {
        run, retryModel,
        isFailed: () => failed,
        reportCurrent: () => publish(),
        externalError(reason: unknown) { if (!waiting) fail(reason); },
        dispose() { active = false; generation++; unsubscribe?.(); offModels(); }
    };
}
