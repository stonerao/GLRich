import { reject } from './errors.js';
import type { ClockState, PlaybackRate } from './types.js';

export const OPERATIONS_DURATION = 900;
export const PRODUCTION_DURATION = 120;
export const PLAYBACK_RATES = [1, 5, 20] as const;

export function createClock(durationSeconds: number, nowMs: number, playing = true): ClockState {
    return { anchorSeconds: 0, anchorTimeMs: nowMs, durationSeconds, rate: 1, playing, replay: false };
}

export function sampleClock(clock: ClockState, nowMs: number): number {
    const elapsed = clock.playing ? Math.max(0, nowMs - clock.anchorTimeMs) * clock.rate / 1000 : 0;
    return Math.min(clock.durationSeconds, Math.max(0, clock.anchorSeconds + elapsed));
}

export function anchorClock(clock: ClockState, nowMs: number): ClockState {
    const seconds = sampleClock(clock, nowMs);
    return { ...clock, anchorSeconds: seconds, anchorTimeMs: nowMs, playing: clock.playing && seconds < clock.durationSeconds };
}

export function setClockPlaying(clock: ClockState, playing: boolean, nowMs: number): ClockState {
    const anchored = anchorClock(clock, nowMs);
    return {
        ...anchored,
        anchorSeconds: playing && anchored.anchorSeconds >= anchored.durationSeconds ? 0 : anchored.anchorSeconds,
        playing
    };
}

export function setClockRate(clock: ClockState, rate: PlaybackRate, nowMs: number): ClockState {
    if (!PLAYBACK_RATES.includes(rate)) reject('INVALID_PLAYBACK_RATE', '播放倍速只支持 1、5、20');
    return { ...anchorClock(clock, nowMs), rate };
}

export function seekClock(clock: ClockState, seconds: number, nowMs: number, replay = true): ClockState {
    if (!Number.isFinite(seconds) || seconds < 0 || seconds > clock.durationSeconds) {
        reject('INVALID_SEEK_TIME', '播放时间超出当前时间域');
    }
    return { ...clock, anchorSeconds: seconds, anchorTimeMs: nowMs, playing: false, replay };
}
