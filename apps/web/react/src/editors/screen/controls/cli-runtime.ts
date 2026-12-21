import { createContext, useCallback, useContext, useLayoutEffect, useRef } from 'react';
import type { CliRuntimePageControlCommand, CliRuntimePageControlSnapshot } from '@w3d/contracts/schemas';
import type { ControlChoice } from './options';

type ActionResult = (() => void) | true | 'invalid-choice' | 'no-change' | 'not-interactable' | 'selection-required' |
    { waitFor: (state: CliRuntimePageControlSnapshot['state']) => boolean };
type Adapter = Omit<CliRuntimePageControlSnapshot, 'version'> & {
    versionKey?: string;
    apply(command: CliRuntimePageControlCommand): ActionResult;
};
type Control = {
    read(): CliRuntimePageControlSnapshot | undefined;
    apply(command: CliRuntimePageControlCommand): ActionResult;
    advance(): void;
    context(): string | undefined;
};
export type CliControlRegistry = Map<string, Control>;
export const CliControlRegistryContext = createContext<CliControlRegistry | null>(null);

export function cliControlOptions(items: readonly ControlChoice[]) {
    return items.flatMap(({ label, value }) => {
        if (typeof value === 'string' && value.length > 512 || typeof value === 'number' && !Number.isFinite(value)) return [];
        return [{ label: label.slice(0, 250), value }];
    }).slice(0, 100);
}

export function useCliControlAdapter(componentId: string, adapter: Adapter) {
    const registry = useContext(CliControlRegistryContext), current = useRef(adapter);
    const observation = useRef<{ signature: string; snapshot: Omit<CliRuntimePageControlSnapshot, 'version'>; version?: string } | undefined>(undefined);
    const advance = useCallback(() => {
        const stored = observation.current;
        if (stored) stored.version = undefined;
    }, []);
    useLayoutEffect(() => {
        if (!registry) return;
        const { canInteract, state, versionKey } = adapter, signature = JSON.stringify([canInteract, state, versionKey]);
        current.current = adapter;
        if (observation.current?.signature !== signature) {
            observation.current = { signature, snapshot: { canInteract, state } };
        }
    });
    useLayoutEffect(() => {
        if (!registry) return;
        const entry: Control = {
            read: () => {
                const stored = observation.current;
                return stored && { ...stored.snapshot, version: stored.version ??= crypto.randomUUID() };
            },
            apply: command => current.current.apply(command),
            advance,
            context: () => current.current.versionKey,
        };
        registry.set(componentId, entry);
        return () => { if (registry.get(componentId) === entry) registry.delete(componentId); };
    }, [advance, componentId, registry]);
    return advance;
}
