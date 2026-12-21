import { useEffect, useState } from 'react';
import type { AssetCapabilities, AssetHost, AssetRecord, AssetScope } from '@w3d/contracts';

type WritableScope = Exclude<AssetScope, 'all'>;
type State = { key: string; host: AssetHost; values: Partial<Record<WritableScope, AssetCapabilities>>; errors: string[] };

export function assetWriteScope(asset: AssetRecord, current: AssetScope, supportsCapabilities: boolean): AssetScope | null {
    const scope = asset.metadata?.scope;
    if (scope === 'public' || scope === 'project') return scope;
    return current === 'all' && supportsCapabilities ? null : current;
}

export function useAssetCapabilities(host: AssetHost | undefined, projectId: string, category: string, scope: AssetScope) {
    const [revision, setRevision] = useState(0), [state, setState] = useState<State | null>(null);
    const key = JSON.stringify([projectId, category, scope, revision]);
    const ready = Boolean(host?.capabilities && state?.host === host && state.key === key);
    useEffect(() => {
        if (!host?.capabilities) return;
        let active = true;
        const capabilities = host.capabilities, scopes: WritableScope[] = scope === 'all' ? ['project', 'public'] : [scope];
        void Promise.allSettled(scopes.map(value => Promise.resolve().then(() => capabilities({ projectId, category, scope: value })))).then(results => {
            if (!active) return;
            const values: State['values'] = {}, errors: string[] = [];
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') values[scopes[index]] = result.value;
                else errors.push((scopes[index] === 'public' ? '公共资源' : '项目资源') + '权限读取失败：' + (result.reason instanceof Error ? result.reason.message : String(result.reason)));
            });
            setState({ key, host, values, errors });
        });
        return () => { active = false; };
    }, [host, projectId, category, scope, key]);
    const values = ready ? state!.values : {};
    return {
        loading: Boolean(host?.capabilities) && !ready,
        error: ready ? state!.errors.join('；') : '',
        canWrite: (value: AssetScope | null) => Boolean(value && (host?.capabilities ? value !== 'all' && values[value]?.canWrite === true : true)),
        maxFileSize: (value: WritableScope) => values[value]?.maxFileSize,
        retry: () => setRevision(value => value + 1)
    };
}
