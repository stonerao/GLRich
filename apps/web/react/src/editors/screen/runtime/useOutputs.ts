import { useEffect, useRef } from 'react';
import type { DataRecord } from '@w3d/screen-core';
import { usePageControlContext } from '../data/provider';
import type { PageRuntimeOverlays } from './overlays';

export function useRuntimeOutputs(componentId: string, values: DataRecord, enabled = true) {
    const context = usePageControlContext(), owner = useRef<ReturnType<PageRuntimeOverlays['createOwner']> | null>(null);
    const write = (patch: DataRecord) => owner.current?.batch(() => { for (const [key, value] of Object.entries(patch)) owner.current!.set(componentId, 'option', key, value); });
    useEffect(() => { const output = enabled ? context?.scope.overlays.createOwner() : undefined; owner.current = output || null; return () => { owner.current = null; output?.dispose(); }; }, [context?.scope, componentId, enabled]);
    useEffect(() => { write(values); }, [context?.scope, context?.document, componentId, values, enabled]);
    return write;
}
