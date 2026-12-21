import { useEffect, useMemo } from 'react';
import { W3DViewer, type W3DViewerProps } from '@w3d/editor-w3d-react';
import { Spinner } from '@w3d/ui';
import { PageAssetProvider, usePageAssetScope } from '../../../../api/assets/provider';
import { executePublicShareDataAccess, type PublicSharedProject } from '../../../../api/public-shares';
import '@w3d/editor-w3d-react/style.css';

type SharedSceneProps = { project: PublicSharedProject; sceneData: Record<string, unknown> };

function SceneViewport({ project, sceneData }: SharedSceneProps) {
    const scope = usePageAssetScope(), { shareCode, shareToken } = project;
    const execute = useMemo<NonNullable<W3DViewerProps['executeDataAccess']>>(
        () => ({ accessCode, accessId, params, signal }) => executePublicShareDataAccess(shareCode, shareToken, { accessCode, accessId, params }, signal),
        [shareCode, shareToken]
    );
    if (!scope) return <div className="public-share-scene-loading"><Spinner label="准备场景资源" /></div>;
    return <W3DViewer projectData={sceneData} assetUrlResolver={scope.resolver} executeDataAccess={execute}
        dracoDecoderPath={import.meta.env.BASE_URL + 'draco/'} />;
}

export function SharedScene({ project, sceneData }: SharedSceneProps) {
    const { shareCode, shareToken, releaseId } = project, title = project.projectName || '三维项目';
    useEffect(() => {
        const previous = document.title;
        document.title = title;
        return () => { document.title = previous; };
    }, [title]);
    return <main className="public-share">
        <section className="public-share-stage public-share-scene-stage" aria-label="三维场景">
            <PageAssetProvider identity={{ shareCode, shareToken, contextKey: 'share-scene:' + shareCode + ':' + releaseId }}>
                <SceneViewport project={project} sceneData={sceneData} />
            </PageAssetProvider>
        </section>
    </main>;
}
