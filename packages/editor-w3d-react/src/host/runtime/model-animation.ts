import type { CliRuntimeAnimationAction, CliRuntimeAnimationResult, CliRuntimeAnimationSnapshot } from '@w3d/contracts/schemas';
import type { ModelLoader } from '@w3d/components/ModelLoader';
import type { W3DRuntime } from '../../runtime/scene.js';
import { requirePreviewScene } from './camera.js';

const methods = { pause: 'pauseAnimation', resume: 'resumeAnimation', stop: 'stopAnimation' } as const;

function observeAnimation(model: ModelLoader): CliRuntimeAnimationSnapshot {
    const clips = model.animations || [];
    const action = model.currentAction;
    const index = action?.isScheduled() ? clips.indexOf(action.getClip()) : -1;
    return {
        state: index < 0 ? 'idle' : model.isPlaying() ? 'playing' : 'paused',
        activeClipIndex: index < 0 ? null : index,
        clipCount: clips.length,
        canPlay: Boolean(model.mixer && clips.length),
    };
}

export function runPreviewModelAnimation(runtime: W3DRuntime, input: CliRuntimeAnimationAction): CliRuntimeAnimationResult {
    requirePreviewScene(runtime);
    const model = runtime.getPreviewAnimatedModel(input.componentId);
    if (!model?.getModel() || model.isLoading) return { ok: false, reason: 'unavailable' };
    const before = observeAnimation(model);
    if (input.type === 'w3d.animation.inspect') {
        const clips = model.getAnimationNames().slice(input.offset, input.offset + input.limit)
            .map((name: string, index: number) => ({ index: input.offset + index, name: name.slice(0, 250) }));
        return { ok: true, clips, animation: before };
    }
    const { command } = input;
    const expectedIndex = command.mode === 'play' ? null : command.expectedClipIndex;
    if (before.state !== command.expectedState || before.activeClipIndex !== expectedIndex) {
        return { ok: false, reason: 'state-changed', animation: before };
    }
    if (!before.canPlay) return { ok: false, reason: 'unavailable' };
    if (command.mode === 'play' && command.clipIndex >= before.clipCount) return { ok: false, reason: 'clip-not-found' };
    try {
        if (command.mode === 'play') model.playAnimation(command.clipIndex);
        else model[methods[command.mode]]();
        return { ok: true, previous: { state: before.state, activeClipIndex: before.activeClipIndex }, animation: observeAnimation(model) };
    } catch {
        return { ok: false, reason: 'unconfirmed' };
    }
}
