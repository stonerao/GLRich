import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { walkComponents, type ScreenDocument } from '@w3d/screen-core';

interface PreviewIdentity { actor: string; projectId: string; releaseId: string; pageUid: string }
const RuntimeScope = createContext<(PreviewIdentity & { container: HTMLDivElement | null; sources: ReadonlyMap<string, string> }) | null>(null);
export const useEmbeddedCliRuntime = () => useContext(RuntimeScope);

export function EmbeddedCliRuntimeScope({ identity, document, children }: { identity: PreviewIdentity | null; document: ScreenDocument; children: ReactNode }) {
    const [container, setContainer] = useState<HTMLDivElement | null>(null);
    const enabled = identity !== null;
    const sources = useMemo(() => new Map(enabled ? [...walkComponents(document.componentList)]
        .filter(component => (component.key || component.chartConfig?.key) === 'W3DEditor' && component.option.projectData && !component.option.projectSource)
        .map(component => [component.id, JSON.stringify(component.option.projectData)]) : []), [document, enabled]);
    return <RuntimeScope value={identity ? { ...identity, sources, container } : null}>
        {children}
        {identity && sources.size > 0 && <div className="cli-w3d-runtime-overlay" ref={setContainer} />}
    </RuntimeScope>;
}
