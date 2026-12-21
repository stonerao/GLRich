import { useCallback, useSyncExternalStore } from 'react';
import type { W3DRuntime } from '../../runtime/scene.js';
import type { BimRuntimeSnapshot } from '../../runtime/bim.js';
import type { AlarmSnapshot } from '../../runtime/alarms/runtime.js';

const empty: BimRuntimeSnapshot = { querying: false, models: [], selection: null };
export function useBimState(runtime: W3DRuntime | null) {
    const manager = runtime?.getBim(), subscribe = useCallback((listener: () => void) => manager?.subscribe(listener) || (() => {}), [manager]);
    return useSyncExternalStore(subscribe, manager?.getSnapshot || (() => empty));
}
const emptyAlarms: AlarmSnapshot = { rules: [], activeAlarms: [] };
export function useAlarmState(runtime: W3DRuntime | null) {
    const manager = runtime?.getAlarms(), subscribe = useCallback((listener: () => void) => manager?.subscribe(listener) || (() => {}), [manager]);
    return useSyncExternalStore(subscribe, manager?.getSnapshot || (() => emptyAlarms));
}
