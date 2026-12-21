import { Button, Dialog, DialogContent, EmptyState, Spinner } from '@w3d/ui';
import { fetchProjectTemplate, type ProjectTemplate, type ProjectTemplateDetail } from '../../../../api/project-templates';
import { useResource } from '../../../data/useResource';
import { ComponentRenderBoundary } from '../../../../editors/screen/runtime/health';
import { SnapshotPreview } from './Snapshot';

export function TemplatePreviewDialog({ templateId, snapshot, close, create }: { templateId: string; snapshot?: ProjectTemplateDetail; close(): void; create(template: ProjectTemplate): void }) {
    const detail = useResource(templateId, signal => fetchProjectTemplate(templateId, signal), !snapshot), template = snapshot || detail.data;
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent className="template-preview-dialog" title={template?.templateName || '模板预览'} description="查看模板固定发布快照中的页面与场景。">
        {detail.loading ? <div className="list-loading"><Spinner label="读取模板预览" /></div> : detail.error || !template ? <EmptyState title="模板预览读取失败" description={detail.error} action={<Button onClick={detail.reload}>重试</Button>} /> : <>
            <div className="template-preview-content"><ComponentRenderBoundary identity={template}><SnapshotPreview key={template.releaseId} snapshot={template} /></ComponentRenderBoundary></div>
            <div className="dialog-actions"><Button onClick={close}>关闭预览</Button><Button variant="primary" disabled={template.status !== 'ENABLED'} onClick={() => create(template)}>使用此模板</Button></div>
        </>}
    </DialogContent></Dialog>;
}
