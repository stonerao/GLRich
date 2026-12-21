import { useEffect, useMemo, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import type { W3DViewerHandle } from '@w3d/editor-w3d-react';
import { applyPreviewCamera, applyPreviewComponentVisibility, capturePreviewScene, focusPreviewComponent, inspectPreviewCamera,
    readPreviewComponentVisibility, readPreviewModelTargets, runPreviewModelAnimation, runPreviewTour } from '@w3d/editor-w3d-react/host';
import { PageAssetProvider, usePageAssetScope } from '../../../api/assets/provider';
import { readToken } from '../../../api/client';
import { fetchProject } from '../../../api/projects';
import { useCliPreviewRuntime } from '../../cli-runtime/preview';
import { loadW3DPreviewSource, type W3DPreviewTarget, type W3DPreviewSource } from './source';
import { W3DProjectPreview } from './Preview';
import '@w3d/editor-w3d-react/style.css';

export function W3DPreviewRoute() {
    const { projectId = '' } = useParams(), [query] = useSearchParams();
    const releaseId = query.get('releaseId'), expectedRevision = query.get('expectedRevision') ?? undefined;
    const draft = query.get('mode')?.toLowerCase() === 'draft';
    const target = useMemo<W3DPreviewTarget>(() => releaseId ? { mode: 'release', releaseId } :
        draft ? { mode: 'draft', expectedRevision } : { mode: 'published' }, [releaseId, expectedRevision, draft]);
    const contextKey = JSON.stringify(['project-preview', projectId, target]);
    return <PageAssetProvider key={contextKey} identity={{ contextKey }}><PreviewRouteBody projectId={projectId} target={target} /></PageAssetProvider>;
}
function PreviewRouteBody({ projectId, target }: { projectId: string; target: W3DPreviewTarget }) {
    const assets = usePageAssetScope(), [retry, setRetry] = useState(0), identity = JSON.stringify([projectId, target, retry]);
    const [state, setState] = useState<{ identity: string; data: W3DPreviewSource | null; error: string } | null>(null);
    useEffect(() => {
        const controller = new AbortController();
        void loadW3DPreviewSource(projectId, target, controller.signal).then(data => {
            if (!controller.signal.aborted) { document.title = data.name + ' · 预览'; setState({ identity, data, error: '' }); }
        }, reason => { if (!controller.signal.aborted) setState({ identity, data: null, error: reason instanceof Error ? reason.message : '加载三维项目失败' }); });
        return () => controller.abort();
    }, [projectId, target, identity]);
    const current = state?.identity === identity ? state : null;
    if (current?.error) return <div className="app-loading"><EmptyState title="三维项目加载失败" description={current.error} action={<Button onClick={() => setRetry(value => value + 1)}>重新加载</Button>} /></div>;
    if (!current?.data || !assets) return <div className="app-loading"><Spinner showLabel label="加载三维项目" /></div>;
    const fixed = target.mode === 'release' || target.mode === 'draft' && target.expectedRevision !== undefined;
    if (target.mode === 'release') return <FixedReleasePreview key={identity} source={current.data} releaseId={target.releaseId} />;
    return <W3DProjectPreview key={identity} source={current.data} interactiveEnabled={!fixed} />;
}

function FixedReleasePreview({ source, releaseId }: { source: W3DPreviewSource; releaseId: string }) {
    const viewer = useRef<W3DViewerHandle>(null);
    const [actor] = useState(readToken);
    const [editable, setEditable] = useState(false), [ready, setReady] = useState(false);
    useEffect(() => {
        if (!actor) return;
        const controller = new AbortController();
        void fetchProject(source.projectId, controller.signal).then(project => {
            if (!controller.signal.aborted && readToken() === actor) setEditable(['OWNER', 'EDIT'].includes(project.currentUserPermission || ''));
        }).catch(() => undefined);
        return () => controller.abort();
    }, [actor, source.projectId]);
    const runtimeForPreview = () => {
        const runtime = viewer.current?.getRuntime();
        if (!runtime || !viewer.current?.isProjectReady(source.projectData)) throw Error('独立三维场景已变化，请重新选择会话');
        return runtime;
    };
    const runtimeControls = useCliPreviewRuntime({
        projectId: source.projectId, actor, releaseId, sceneId: 'standalone', allowed: editable && ready, failed: false,
        applyCamera: camera => applyPreviewCamera(runtimeForPreview(), camera),
        focusComponent: id => focusPreviewComponent(runtimeForPreview(), id),
        inspectCamera: () => inspectPreviewCamera(runtimeForPreview()),
        runTour: input => runPreviewTour(runtimeForPreview(), input),
        runModelAnimation: input => runPreviewModelAnimation(runtimeForPreview(), input),
        capture: signal => capturePreviewScene(runtimeForPreview(), signal),
        modelTargets: query => readPreviewModelTargets(runtimeForPreview(), query),
        setLayerVisibility: input => applyPreviewComponentVisibility(runtimeForPreview(), input),
        inspectLayerVisibility: id => readPreviewComponentVisibility(runtimeForPreview(), id),
    });
    return <W3DProjectPreview source={source} interactiveEnabled={false} ref={viewer}
        onStatus={status => setReady(!status.loading && !status.error)}
        runtimeControls={<div className="cli-w3d-runtime-overlay">{runtimeControls}</div>} />;
}
