import { useRef } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { fetchCommunityDetail, type CommunityDetail, type CommunityItem } from '../../../api/project-community';
import { ComponentRenderBoundary } from '../../../editors/screen/runtime/health';
import { useResource } from '../../data/useResource';
import { SnapshotPreview } from '../templates/preview/Snapshot';

export function CommunityPreview({ id, snapshot, close, copy }: { id: string; snapshot?: CommunityDetail; close(): void; copy(value: CommunityItem): void }) {
    const token = useRef(readToken());
    const resource = useResource(id, async signal => { const value = await fetchCommunityDetail(id, signal); if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开作品'); return value; }, !snapshot);
    const item = snapshot || resource.data;
    const preview = item && {
        id: item.id, projectId: item.projectId, releaseId: item.releaseId, projectType: item.projectType, sceneData: item.projectData,
        homePageUid: item.homePageUid, pageFolders: item.pageFolders,
        pages: item.pages?.map(page => ({ ...page, description: page.description || undefined }))
    };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="template-preview-dialog" title={item?.title || '社区作品预览'} description="查看作品的固定发布快照。">
        {resource.loading ? <div className="list-loading"><Spinner label="读取作品预览" /></div> : resource.error || !item || !preview ? <EmptyState title="作品预览读取失败" description={resource.error} action={<Button onClick={resource.reload}>重试</Button>} /> : <>
            <div className="template-preview-content"><ComponentRenderBoundary identity={item}><SnapshotPreview key={item.releaseId} snapshot={preview} contextPrefix="community" emptyTitle="当前作品暂无可渲染预览" /></ComponentRenderBoundary></div>
            <div className="dialog-actions"><Button onClick={close}>关闭预览</Button><Button variant="primary" onClick={() => copy(item)}>复制到我的项目</Button></div>
        </>}
    </DialogContent></Dialog>;
}
