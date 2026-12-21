import { useEffect } from 'react';
import { usePageControlContext } from '../data/provider';
import type { ComponentRuntimeMethods } from './events';

export function useComponentMethods(id: string, methods: ComponentRuntimeMethods | null, enabled: boolean) {
    const context = usePageControlContext(), events = context?.scope.events;
    useEffect(() => methods && enabled ? events?.acquireMethods(id, methods) : undefined, [events, id, methods, enabled]);
}
