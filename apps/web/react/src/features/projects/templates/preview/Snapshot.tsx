import { lazy, Suspense } from 'react';
import { Spinner, Tabs, TabsContent, TabsList, TabsTrigger } from '@w3d/ui';
import type { ProjectTemplateDetail } from '../../../../api/project-templates';

const TemplateScenePreview = lazy(() => import('./Scene').then(module => ({ default: module.TemplateScenePreview })));
const TemplateScreenPreview = lazy(() => import('./Screen').then(module => ({ default: module.TemplateScreenPreview })));

type Snapshot = Pick<ProjectTemplateDetail, 'id' | 'projectId' | 'releaseId' | 'projectType' | 'homePageUid' | 'pageFolders' | 'pages' | 'sceneData'>;

export function SnapshotPreview({ snapshot, contextPrefix = 'template', emptyTitle }: {
    snapshot: Snapshot;
    contextPrefix?: string;
    emptyTitle?: string;
}) {
    const pages = <Suspense fallback={<Spinner showLabel label="加载页面预览" />}>
        <TemplateScreenPreview template={snapshot} contextPrefix={contextPrefix} emptyTitle={emptyTitle} />
    </Suspense>;
    if (snapshot.projectType !== '3d' || !snapshot.sceneData) return pages;

    const scene = <Suspense fallback={<Spinner showLabel label="加载场景预览" />}>
        <TemplateScenePreview template={snapshot} contextPrefix={contextPrefix} />
    </Suspense>;
    if (!snapshot.pages?.length) return scene;

    return (
        <Tabs defaultValue="scene" className="template-snapshot-tabs">
            <TabsList aria-label="预览内容">
                <TabsTrigger value="scene">三维场景</TabsTrigger>
                <TabsTrigger value="pages">发布页面</TabsTrigger>
            </TabsList>
            <TabsContent value="scene" className="template-snapshot-panel">{scene}</TabsContent>
            <TabsContent value="pages" className="template-snapshot-panel">{pages}</TabsContent>
        </Tabs>
    );
}
