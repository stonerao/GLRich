import { useEffect, useMemo } from 'react';
import { W3DViewer, type W3DViewerProps } from '@w3d/editor-w3d-react';
import { record } from '@w3d/screen-core';
import { Spinner } from '@w3d/ui';
import { PageAssetProvider, usePageAssetScope } from '../api/assets/provider';
import { readToken } from '../api/client';
import { executeW3DDataAccess } from '../api/w3d-data';
import type { StandalonePayload } from './export-payload';
import '@w3d/editor-w3d-react/style.css';

type SceneProps = { sceneData: Record<string, unknown>; liveToken: string };

function savedScene(scene: Record<string, unknown>) {
    const components = Array.isArray(scene.components) ? scene.components : [];
    const alarms = Array.isArray(scene.alarmRules) ? scene.alarmRules : [];
    return {
        ...scene,
        dataSourceConfig: {},
        components: components.map(input => {
            const component = record(input), binding = record(component.dataBinding);
            const sources = Array.isArray(binding.sources) ? binding.sources : [];
            return { ...component, dataBinding: { ...binding, sources: sources.filter(source => record(source).mode === 'local') } };
        }),
        alarmRules: alarms.filter(input => {
            const rule = record(input);
            return rule.sourceMode === 'variable' || (!rule.sourceMode && !rule.sourceId);
        })
    };
}

function SceneViewport({ sceneData, liveToken, desktop }: SceneProps & { desktop: boolean }) {
    const scope = usePageAssetScope();
    const data = useMemo(() => desktop || liveToken ? sceneData : savedScene(sceneData), [desktop, sceneData, liveToken]);
    const execute = useMemo<W3DViewerProps['executeDataAccess']>(() => liveToken ? async request => {
        if (readToken() !== liveToken) throw new Error('业务账号已变化');
        const result = await executeW3DDataAccess(request);
        request.signal.throwIfAborted();
        if (readToken() !== liveToken) throw new Error('业务账号已变化');
        return result;
    } : undefined, [liveToken]);
    if (!scope) return <div className="list-loading"><Spinner label="准备场景资源" /></div>;
    return <W3DViewer projectData={data} assetUrlResolver={scope.resolver} executeDataAccess={execute}
        dracoDecoderPath={import.meta.env.BASE_URL + 'draco/'} />;
}

export function StandaloneScene({ payload, sceneData, liveToken }: SceneProps & { payload: StandalonePayload }) {
    const { id, projectName } = payload.project;
    useEffect(() => { document.title = projectName; }, [projectName]);
    return <main className="screen-preview standalone-scene" aria-label={projectName}>
        <PageAssetProvider key={liveToken} identity={{ contextKey: 'standalone-scene:' + id }}>
            <SceneViewport sceneData={sceneData} liveToken={liveToken} desktop={Boolean(payload.desktop)} />
        </PageAssetProvider>
    </main>;
}
