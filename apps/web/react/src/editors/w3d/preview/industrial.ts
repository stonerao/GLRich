import { useEffect, useRef, useState } from 'react';
import type { W3DViewerProps } from '@w3d/editor-w3d-react';
import { createValueSignal } from '@w3d/screen-core';
import { readToken } from '../../../api/client';
import { usePageAssetScope } from '../../../api/assets/provider';
import { readRuntimeAgentContext, runtimeAgentContextState } from '../../../features/agent/industrial/context';
import { createRuntimePreviewAgentHost } from '../../../features/agent/industrial/host';
import type { RuntimeSceneAgentHost } from '../../../features/agent/industrial/Entry';
import { createIndustrialRuntimeRegistry } from '../../../features/agent/industrial/runtime';
import { createIndustrialWorkbenchRegistry } from '../../screen/industrial/workspace/registry';
import { IndustrialHost } from '../../screen/w3d/industrial/host';
import { canonical, type IndustrialHostState } from '../../screen/w3d/industrial/model';
import type { W3DPreviewSource } from './source';
import { standaloneSceneTools } from './capabilities';

type Runtime = Parameters<NonNullable<W3DViewerProps['onReady']>>[0];
const disabled: IndustrialHostState = { phase: 'disabled', mode: null, canWriteBusiness: false, message: '' };
export function useStandalonePreviewIndustrial(source: W3DPreviewSource, enabled: boolean) {
    const assets = usePageAssetScope(), login = readToken(), [instance] = useState(() => 'w3d:' + crypto.randomUUID());
    const [runtime] = useState(() => createValueSignal<Runtime | null>(null)), [state, setState] = useState(disabled);
    const current = useRef<IndustrialHost | null>(null), [agent, setAgent] = useState<RuntimeSceneAgentHost | null>(null);
    useEffect(() => {
        if (!enabled || !assets) { setState(disabled); setAgent(null); return; }
        let active = true, stamp = '';
        const workbenches = createIndustrialWorkbenchRegistry(), registry = createIndustrialRuntimeRegistry(workbenches);
        const host = new IndustrialHost({ getScene: () => runtime.value?.getScene() || null,
            getTarget: () => ({ standalone: true, projectId: source.projectId, pageUid: '', sceneInstanceId: '', preview: true, source: source.source, projectData: source.projectData }),
            ensureAssetsReady: async () => { assets.resolver.assertActive(); await assets.resolver.ready; assets.resolver.assertActive(); },
            onStatus: value => {
                if (!active) return;
                runtime.value?.getScene()?.getRuntimeService('readiness')?.setBusiness({ state: value.phase === 'waiting' || value.phase === 'connecting' ? 'pending' : value.phase, mode: value.mode, canWriteBusiness: value.canWriteBusiness, message: value.message });
                const next = canonical([value.phase, value.mode, value.message, value.sessionId, value.version, value.sessionState?.generation]);
                if (next !== stamp) { stamp = next; setState(value); }
            } });
        current.current = host;
        registry.registerIndustrialRuntimeHost({ id: instance, name: source.name,
            availableTools: () => standaloneSceneTools(runtime.value?.getScene()),
            scope: () => ({ businessProjectId: source.projectId, pageUid: '', sceneRef: instance }), scene: () => runtime.value?.getScene() || null, industrial: () => host,
            getSourceIdentity: () => ({ projectId: source.projectId, pageUid: '', sceneRef: instance, sourceProjectId: source.source.projectId, sourceKind: source.source.kind, sourceRevision: source.source.revision, sourceReleaseId: source.source.releaseId })
        }, runtime.subscribe);
        setAgent({ async open() {
            const context = await readRuntimeAgentContext({ scope: 'W3D', projectId: source.projectId, pageUid: '', pageName: source.name, sceneRef: instance, components: [] }, registry);
            return { host: createRuntimePreviewAgentHost(context, registry, () => [], source.name + ' · 场景运行'), getState: () => runtimeAgentContextState(context) };
        } });
        return () => {
            active = false; if (current.current === host) current.current = null;
            registry.dispose(); workbenches.dispose(); host.dispose();
            runtime.value?.getScene()?.getRuntimeService('industrial')?.connect({ mode: 'remote' });
        };
    }, [source, enabled, assets, login, instance, runtime]);
    return { state: enabled ? state : disabled, agent: enabled ? agent : null,
        onRuntime: (value: Runtime | null) => { runtime.value = value; }, onReady: () => current.current?.viewerReady(), retry: () => current.current?.retry() };
}
