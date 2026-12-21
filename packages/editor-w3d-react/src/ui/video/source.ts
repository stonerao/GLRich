import { useEffect, useState } from 'react';
import { normalizeW3DProject, type Config, type W3DProject } from '../../core/index.js';

export interface VideoSource { getSnapshot(): { document: W3DProject }; subscribe(listener: () => void): () => void }
export function useVideoSource(projectData: Config): VideoSource {
    const [source] = useState(() => {
        let document = normalizeW3DProject(projectData);
        const listeners = new Set<() => void>();
        return { getSnapshot: () => ({ document }), subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; }, update(value: Config) { document = normalizeW3DProject(value); for (const listener of listeners) listener(); } };
    });
    useEffect(() => { source.update(projectData); }, [projectData, source]);
    return source;
}
