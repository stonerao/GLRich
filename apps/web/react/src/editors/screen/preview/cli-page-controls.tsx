import { useLayoutEffect, type RefObject } from 'react';
import { flushSync } from 'react-dom';
import {
    cliRuntimePageControlSnapshotSchema, type CliRuntimePageControlAction, type CliRuntimePageControlResult, type CliRuntimePageControlType,
} from '@w3d/contracts/schemas';
import type { CliControlRegistry } from '../controls/cli-runtime';
import { usePageControlContext } from '../data/provider';
import { renderedLayer } from './cli-layer-control';

export type ScreenPageControl = (action: CliRuntimePageControlAction, type: CliRuntimePageControlType, signal: AbortSignal) => Promise<CliRuntimePageControlResult>;

export function CliPageControlBinding({ root, registry, control }: {
    root: RefObject<HTMLDivElement | null>;
    registry: CliControlRegistry;
    control: RefObject<ScreenPageControl | null>;
}) {
    const events = usePageControlContext()?.scope.events;
    useLayoutEffect(() => {
        if (!events) return;
        control.current = async (action, type, signal) => {
            const target = registry.get(action.componentId);
            const available = () => {
                const canvas = root.current?.querySelector('.screen-stage > .screen-canvas');
                const layer = canvas && renderedLayer(canvas, action.componentId);
                return !signal.aborted && registry.get(action.componentId) === target && events.isActive() &&
                    layer?.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
            };
            if (!target || !available()) return { ok: false, reason: 'unavailable' };
            const before = cliRuntimePageControlSnapshotSchema.safeParse(target.read()).data;
            if (!before || before.state.componentType !== type) return { ok: false, reason: 'unavailable' };
            if (action.type === 'preview.control.inspect') return { ok: true, control: before };
            if (before.version !== action.expectedVersion) return { ok: false, reason: 'state-changed', control: before };
            if (!before.canInteract) return { ok: false, reason: 'not-interactable', control: before };
            const dispatch = flushSync(() => target.apply(action.command));
            if (typeof dispatch === 'string') return { ok: false, reason: dispatch, control: before };
            target.advance();
            if (typeof dispatch === 'object') {
                const context = target.context();
                while (available() && target.context() === context) {
                    const confirmed = cliRuntimePageControlSnapshotSchema.safeParse(target.read()).data;
                    if (!confirmed || confirmed.state.componentType !== type) break;
                    if (dispatch.waitFor(confirmed.state)) return { ok: true, control: confirmed, previousVersion: before.version };
                    if ('status' in confirmed.state && confirmed.state.status === 'error') break;
                    await new Promise(resolve => window.setTimeout(resolve, 50));
                }
                return { ok: false, reason: 'unconfirmed' };
            }
            const after = cliRuntimePageControlSnapshotSchema.safeParse(target.read()).data;
            if (typeof dispatch === 'function') dispatch();
            return after ? { ok: true, control: after, previousVersion: before.version } : { ok: false, reason: 'unconfirmed' };
        };
        return () => { control.current = null; };
    }, [control, events, registry, root]);
    return null;
}
