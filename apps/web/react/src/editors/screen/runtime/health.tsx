import { Component, createContext, useContext, useEffect, useId, useMemo, type ReactNode } from 'react';
import { Spinner } from '@w3d/ui';
import './health.css';

export interface CanvasRenderStatus { errors: string[]; pending: number }
function createHealthScope() {
    const entries = new Map<string, { error: string; pending: boolean }>(), listeners = new Set<() => void>();
    let snapshot: CanvasRenderStatus = { errors: [], pending: 0 };
    return {
        getSnapshot: () => snapshot,
        subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
        report: (key: string, value: { error: string; pending: boolean } | null) => {
            const current = entries.get(key);
            if (value ? current?.error === value.error && current?.pending === value.pending : !current) return;
            if (value) entries.set(key, value); else entries.delete(key);
            snapshot = { errors: [...new Set([...entries.values()].map(entry => entry.error).filter(Boolean))], pending: [...entries.values()].filter(entry => entry.pending).length };
            listeners.forEach(listener => listener());
        }
    };
}
const HealthContext = createContext<ReturnType<typeof createHealthScope> | null>(null);
export function CanvasRenderHealth({ identity, onStatus, children }: { identity: unknown; onStatus?: (status: CanvasRenderStatus) => void; children: ReactNode }) {
    const scope = useMemo(createHealthScope, [identity]);
    useEffect(() => {
        if (!onStatus) return;
        onStatus(scope.getSnapshot()); return scope.subscribe(() => onStatus(scope.getSnapshot()));
    }, [scope, onStatus]);
    return <HealthContext value={scope}>{children}</HealthContext>;
}
export function useRenderStatus(error = '', pending = false) {
    const scope = useContext(HealthContext), key = useId();
    useEffect(() => { scope?.report(key, { error, pending }); return () => scope?.report(key, null); }, [scope, key, error, pending]);
}
export function RenderLoading({ label }: { label: string }) {
    useRenderStatus('', true);
    return <div className="screen-render-loading"><Spinner label={label} showLabel /></div>;
}
function RenderFailure({ error }: { error: Error }) {
    useRenderStatus(error.message);
    return <div className="screen-component-error" role="alert">{error.message}</div>;
}
export class ComponentRenderBoundary extends Component<{ identity: unknown; children: ReactNode; onError?: (error: Error) => void }, { identity: unknown; error: Error | null }> {
    state: { identity: unknown; error: Error | null } = { identity: this.props.identity, error: null };
    static getDerivedStateFromProps(props: { identity: unknown }, state: { identity: unknown }) { return props.identity === state.identity ? null : { identity: props.identity, error: null }; }
    static getDerivedStateFromError(error: Error) { return { error }; }
    componentDidCatch(error: Error) { this.props.onError?.(error); }
    render() { return this.state.error ? <RenderFailure error={this.state.error} /> : this.props.children; }
}
