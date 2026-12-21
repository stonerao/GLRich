import { W3DViewer, type W3DViewerHandle, type W3DViewerProps } from '@w3d/editor-w3d-react';
import type { ReactNode, Ref } from 'react';
import { record } from '@w3d/screen-core';
import { Button } from '@w3d/ui';
import { usePageAssetScope } from '../../../api/assets/provider';
import { executeW3DDataAccess, fetchW3DDataAccess } from '../../../api/w3d-data';
import { RuntimeSceneAgent, type RuntimeSceneAgentHost, type RuntimeSceneAgentPortal } from '../../../features/agent/industrial/Entry';
import { useStandalonePreviewIndustrial } from './industrial';
import type { W3DPreviewSource } from './source';
import './style.css';

export interface W3DProjectPreviewProps extends Pick<W3DViewerProps, 'onRuntime' | 'onReady' | 'onStatus' | 'onRuntimeEvent' | 'onRuntimeEventSample' | 'assetUrlResolver' | 'cameraVideoHandler'> {
    source: W3DPreviewSource;
    interactiveEnabled?: boolean;
    isControls?: boolean;
    runtimeAgentHost?: RuntimeSceneAgentHost;
    runtimeAgentPortal?: RuntimeSceneAgentPortal;
    runtimeControls?: ReactNode;
    ref?: Ref<W3DViewerHandle>;
}
export function W3DProjectPreview({ source, interactiveEnabled = true, isControls = true, runtimeAgentHost, runtimeAgentPortal, runtimeControls, onRuntime, onReady, onStatus, onRuntimeEvent, onRuntimeEventSample, assetUrlResolver, cameraVideoHandler, ref }: W3DProjectPreviewProps) {
    const assets = usePageAssetScope(), enabled = interactiveEnabled && record(source.projectData.businessRuntime).enabled === true;
    const industrial = useStandalonePreviewIndustrial(source, enabled);
    const agent = runtimeAgentHost || industrial.agent;
    return <div className="react-w3d-project-preview" data-release-id={source.source.releaseId || undefined} data-draft-revision={source.draftRevision}>
        <W3DViewer ref={ref} projectData={source.projectData} interactive={isControls} eventsEnabled={interactiveEnabled} industrialMode="remote" modelCacheEnabled={source.mode !== 'draft'}
            dracoDecoderPath={import.meta.env.BASE_URL + 'draco/'} assetUrlResolver={assetUrlResolver ?? assets?.resolver} executeDataAccess={executeW3DDataAccess} fetchDataAccess={fetchW3DDataAccess}
            onRuntime={runtime => { industrial.onRuntime(runtime); onRuntime?.(runtime); }} onReady={runtime => { industrial.onReady(); onReady?.(runtime); }}
            onStatus={onStatus} onRuntimeEvent={onRuntimeEvent} onRuntimeEventSample={onRuntimeEventSample} cameraVideoHandler={cameraVideoHandler} />
        {runtimeControls}
        {industrial.state.message && <div className="react-w3d-preview-business-status" role={industrial.state.phase === 'error' ? 'alert' : 'status'}>{industrial.state.message}{industrial.state.phase === 'error' && <Button size="sm" onClick={industrial.retry}>重新连接</Button>}</div>}
        {interactiveEnabled && agent && <RuntimeSceneAgent host={agent} portal={runtimeAgentPortal} />}
    </div>;
}
