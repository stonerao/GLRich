import type { CliRuntimeAnimationAction, CliRuntimeAnimationResult } from '@w3d/contracts/schemas';
import type { RuntimeReceipt } from './runtime-session';

export function animationOutcome(action: CliRuntimeAnimationAction, result: CliRuntimeAnimationResult, now: number): Partial<RuntimeReceipt> {
  const command = action.type === 'w3d.animation.control' ? action.command : undefined;
  const invalid = { status: command ? 'unconfirmed' : 'failed', code: 'RUNTIME_ANIMATION_STATE_INVALID' } as const;
  if (!result.ok && result.reason === 'unconfirmed') return { status: 'unconfirmed', code: 'RUNTIME_ANIMATION_UNCONFIRMED' };
  if (!('animation' in result)) {
    return { status: 'failed', browserApplied: false,
      code: result.reason === 'clip-not-found' ? 'RUNTIME_ANIMATION_CLIP_NOT_FOUND' : 'RUNTIME_ANIMATION_UNAVAILABLE' };
  }
  const { animation } = result;
  const { state, activeClipIndex, clipCount } = animation;
  if (state === 'idle' ? activeClipIndex !== null : activeClipIndex === null || activeClipIndex >= clipCount || !animation.canPlay) return invalid;
  const observedAnimation: RuntimeReceipt['observedAnimation'] = { ...animation, componentId: action.componentId };
  const success = { status: 'succeeded' as const, confirmedAt: new Date(now).toISOString(), runtimeExecuted: true };
  const expectedIndex = command && command.mode !== 'play' ? command.expectedClipIndex : null;
  if (!result.ok) {
    return command && (state !== command.expectedState || activeClipIndex !== expectedIndex)
      ? { status: 'failed', code: 'RUNTIME_ANIMATION_STATE_CHANGED', runtimeExecuted: true, browserApplied: false, observedAnimation }
      : invalid;
  }
  if (action.type === 'w3d.animation.inspect') {
    const { offset, limit } = action;
    const count = Math.min(limit, Math.max(0, clipCount - offset));
    if (result.previous || result.clips?.length !== count || result.clips.some((clip, index) => clip.index !== offset + index)) return invalid;
    return { ...success, browserApplied: false,
      observedAnimation: { ...observedAnimation, clips: result.clips, nextOffset: offset + count < clipCount ? offset + count : null } };
  }
  const { mode, expectedState } = action.command;
  const nextState = mode === 'stop' ? 'idle' : mode === 'pause' ? 'paused' : 'playing';
  const nextIndex = mode === 'stop' ? null : mode === 'play' ? action.command.clipIndex : expectedIndex;
  if (result.previous?.state !== expectedState || result.previous.activeClipIndex !== expectedIndex || result.clips ||
      state !== nextState || activeClipIndex !== nextIndex) return invalid;
  return { ...success, browserApplied: true, observedAnimation };
}
