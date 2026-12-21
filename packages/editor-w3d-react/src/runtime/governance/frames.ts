import type { Scene } from '@w3d/engine';

export interface SceneFrameSample { fps: number; frames: number; elapsedMs: number }
export function createSceneFrameSampler(scene: Scene) {
    let active = false, start: number | undefined, frames = 0, sampledAt = 0, sample: SceneFrameSample | null = null;
    const reset = () => { start = undefined; frames = 0; sampledAt = 0; sample = null; };
    const service = {
        update(now: number) {
            if (!active || scene.options.isRendering === false) { reset(); return; }
            if (start === undefined) { start = now; return; }
            frames++;
            const elapsedMs = now - start;
            if (elapsedMs >= 1000) { sample = { fps: Math.round(frames * 1000 / elapsedMs), frames, elapsedMs }; sampledAt = now; frames = 0; start = now; }
        },
        dispose: reset
    };
    return {
        setActive(value: boolean) {
            if (active === value) return;
            active = value;
            if (active) scene.setRuntimeService?.('react-governance-frames', service);
            else { scene.removeRuntimeService?.('react-governance-frames', service); reset(); }
        },
        getSample(): SceneFrameSample | null {
            return active && scene.options?.isRendering !== false && !(typeof document !== 'undefined' && document.hidden) && performance.now() - sampledAt < 3000 ? sample : null;
        },
        dispose() { active = false; scene.removeRuntimeService?.('react-governance-frames', service); reset(); }
    };
}
