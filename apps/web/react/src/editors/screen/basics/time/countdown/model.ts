import { useLayoutEffect, useState } from 'react';
import { readComponentValue, type ScreenComponent } from '@w3d/screen-core';
import { padTime } from '../format';
import { useWallTick } from '../tick';

export function countdownNumber(value: unknown): number | null {
    if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return null;
    const number = Number(value); return Number.isFinite(number) ? number : null;
}
export function countdownInput(component: ScreenComponent) {
    const absolute = component.option.useEndDate === true, value = countdownNumber(absolute ? component.option.endDate : readComponentValue(component));
    return { absolute, value };
}
export function countdownParts(seconds: number, showDay: boolean) {
    const hours = Math.floor(seconds / 3600);
    return [...showDay ? [{ value: Math.floor(seconds / 86400), unit: '天' }] : [], { value: showDay ? hours % 24 : hours, unit: '时' }, { value: Math.floor(seconds / 60) % 60, unit: '分' }, { value: seconds % 60, unit: '秒' }].map(part => ({ ...part, text: padTime(part.value) }));
}
export function useCountdown(component: ScreenComponent, available: boolean, canRun: boolean, visible: boolean, requestIdentity?: string) {
    const input = countdownInput(component), signature = JSON.stringify([component.id, input, requestIdentity]);
    const start = () => {
        const startedAt = Date.now(), target = input.value === null ? null : input.absolute ? input.value : startedAt + Math.max(0, input.value) * 1000;
        return { signature, canRun, initialized: available, startedAt, target: target !== null && Number.isFinite(target) ? target : null };
    };
    const [state, setState] = useState(start);
    useLayoutEffect(() => {
        if (!available) return;
        setState(previous => previous.initialized && previous.signature === signature && previous.canRun === canRun ? previous : start());
    }, [signature, available, canRun]);
    const tick = useWallTick(available && canRun && visible && state.target !== null, 1000, state.target), now = canRun ? tick : state.startedAt;
    return !available || state.target === null ? null : Math.max(0, Math.ceil((state.target - now) / 1000));
}
