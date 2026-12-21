import type { CliRuntimeTourAction, CliRuntimeTourResult, CliRuntimeTourSnapshot } from '@w3d/contracts/schemas';
import type { CameraTour } from '@w3d/components/CameraTour';
import type { W3DRuntime } from '../../runtime/scene.js';
import { requirePreviewScene } from './camera.js';

function observeTour(tour: CameraTour): CliRuntimeTourSnapshot {
    const viewCount = tour.views.length, index = tour.currentViewIndex;
    return {
        state: !tour.isTouring ? 'idle' : tour.isPaused ? 'paused' : 'playing',
        viewCount, viewIndex: Number.isInteger(index) && index >= 0 && index < viewCount ? index : null,
        loopCount: tour.getLoopCount(), completedLoops: tour.completedLoops,
    };
}

export function runPreviewTour(runtime: W3DRuntime, input: CliRuntimeTourAction): CliRuntimeTourResult {
    requirePreviewScene(runtime);
    const tour = runtime.getPreviewCameraTour(input.componentId);
    if (!tour) return { ok: false, reason: 'unavailable' };
    const before = observeTour(tour);
    if (input.type === 'w3d.tour.inspect') return { ok: true, tour: before };
    const { command } = input;
    if (before.state !== command.expectedState) return { ok: false, reason: 'state-changed', tour: before };
    // 零时长的无限循环会在 SDK 内同步递归，必须在调用前拒绝。
    if ((command.mode === 'start' || command.mode === 'resume') && before.loopCount === 0 && tour.getDuration() === 0) {
        return { ok: false, reason: 'unavailable' };
    }
    try {
        const applied = command.mode === 'stop' ? tour.stop({ resetToStart: command.resetView === true }) : tour[command.mode]();
        return applied ? { ok: true, previousState: before.state, tour: observeTour(tour) } : { ok: false, reason: 'unavailable' };
    } catch {
        return { ok: false, reason: 'unconfirmed' };
    }
}
