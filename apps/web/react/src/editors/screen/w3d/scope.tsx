import { createContext, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react';
import type { W3DViewerProps } from '@w3d/editor-w3d-react';
import type { DataRecord, ScreenSession } from '@w3d/screen-core';
import type { IndustrialHost } from './industrial/host';

type Runtime = Parameters<NonNullable<W3DViewerProps['onReady']>>[0];
function createScope(owner: object, session: ScreenSession | undefined, authoring: boolean) {
    const runtimes = new Map<string, Runtime>(),
        pauses = new Map<string, number>(),
        listeners = new Set<() => void>();
    const industrial = new Map<string, IndustrialHost>();
    const cameraVideos = new Map<string, Map<object, (request: { featureRef: string; entityRef: string }) => boolean>>();
    const eventSamples = new Map<string, Map<string, DataRecord>>();
    const readiness = new Map<string, { fingerprint: string; authored: boolean; project: DataRecord; ready: () => boolean; wait: (signal: AbortSignal) => Promise<void> }>();
    let version = 0;
    const notify = () => {
        version++;
        listeners.forEach((listener) => listener());
    };
    return {
        owner,
        session,
        authoring,
        runtime: (id: string) => runtimes.get(id),
        readiness: (id: string) => readiness.get(id),
        registerReadiness(id: string, fingerprint: string, authored: boolean, project: DataRecord, ready: () => boolean, wait: (signal: AbortSignal) => Promise<void>) {
            const binding = { fingerprint, authored, project, ready, wait }; readiness.set(id, binding); notify();
            return () => { if (readiness.get(id) === binding) { readiness.delete(id); notify(); } };
        },
        async whenDocumentReady(id: string, fingerprint: string, signal: AbortSignal, allowRetained = false) {
            const binding = readiness.get(id);
            if (!binding || binding.fingerprint !== fingerprint || !binding.authored && !allowRetained) throw Error('三维场景来源尚未同步，请稍后重试');
            await binding.wait(signal);
            if (readiness.get(id) !== binding) throw Error('三维场景来源已变化，请重新操作');
        },
        async whenProjectReady(id: string, project: DataRecord, signal: AbortSignal) {
            const binding = readiness.get(id);
            if (!binding || binding.project !== project) throw Error('三维场景来源尚未同步，请稍后重试');
            await binding.wait(signal);
            if (readiness.get(id) !== binding) throw Error('三维场景来源已变化，请重新操作');
        },
        isProjectReady(id: string, project: DataRecord) {
            const binding = readiness.get(id);
            return Boolean(binding && binding.project === project && binding.ready());
        },
        registerCameraVideo(id: string, owner: object, handler: (request: { featureRef: string; entityRef: string }) => boolean) {
            const handlers = cameraVideos.get(id) || new Map(); handlers.set(owner, handler); cameraVideos.set(id, handlers);
            return () => { if (handlers.get(owner) === handler) handlers.delete(owner); if (!handlers.size && cameraVideos.get(id) === handlers) cameraVideos.delete(id); };
        },
        requestCameraVideo(id: string, request: { featureRef: string; entityRef: string }) {
            const handlers = cameraVideos.get(id);
            return !pauses.has(id) && runtimes.has(id) && handlers?.size === 1 ? [...handlers.values()][0](request) : false;
        },
        industrial: (id: string) => industrial.get(id),
        registerIndustrial(id: string, host: IndustrialHost | null) {
            if ((industrial.get(id) || null) === host) return;
            if (host) industrial.set(id, host);
            else industrial.delete(id);
            notify();
        },
        industrialChanged(id: string, host: IndustrialHost) {
            if (industrial.get(id) === host) notify();
        },
        register: (id: string, runtime: Runtime | null) => {
            if ((runtimes.get(id) || null) === runtime) return;
            eventSamples.delete(id);
            if (runtime) runtimes.set(id, runtime);
            else runtimes.delete(id);
            notify();
        },
        captureEvent(id: string, payload: DataRecord) {
            if (!runtimes.has(id) || pauses.has(id)) return;
            const samples = eventSamples.get(id) || new Map<string, DataRecord>();
            samples.set(String(payload.trigger || ''), JSON.parse(JSON.stringify(payload)));
            eventSamples.set(id, samples);
            notify();
        },
        eventSample: (id: string, trigger: string) => (pauses.has(id) ? undefined : eventSamples.get(id)?.get(trigger)),
        clearEventSamples(id: string) {
            if (eventSamples.delete(id)) notify();
        },
        getSnapshot: () => version,
        subscribe: (listener: () => void) => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        },
        paused: (id: string) => Boolean(pauses.get(id)),
        pause: (id: string) => {
            pauses.set(id, (pauses.get(id) || 0) + 1);
            notify();
            let released = false;
            return () => {
                if (released) return;
                released = true;
                const count = (pauses.get(id) || 1) - 1;
                if (count) pauses.set(id, count);
                else pauses.delete(id);
                notify();
            };
        }
    };
}
const Context = createContext<ReturnType<typeof createScope> | null>(null);
function OwnedScope({ owner, session, authoring, children }: { owner: object; session?: ScreenSession; authoring: boolean; children: ReactNode }) {
    const scope = useMemo(() => createScope(owner, session, authoring), [owner, session, authoring]);
    return <Context value={scope}>{children}</Context>;
}
export function EmbeddedSceneScope({
    owner,
    session,
    authoring = Boolean(session),
    children
}: {
    owner: object;
    session?: ScreenSession;
    authoring?: boolean;
    children: ReactNode;
}) {
    const parent = useContext(Context);
    return parent?.owner === owner && parent.authoring === authoring ? (
        children
    ) : (
        <OwnedScope owner={owner} session={session} authoring={authoring}>
            {children}
        </OwnedScope>
    );
}
export function useEmbeddedScenes() {
    return useContext(Context);
}
export function useScenePaused(id: string) {
    const scope = useContext(Context);
    return useSyncExternalStore(
        scope?.subscribe || (() => () => {}),
        () => scope?.paused(id) || false,
        () => false
    );
}
