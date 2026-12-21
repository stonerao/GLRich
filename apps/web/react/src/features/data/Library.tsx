import { useState } from 'react';
import { Link, Navigate, useLocation, useSearchParams } from 'react-router-dom';
import { Eye, MoreHorizontal, Plus } from 'lucide-react';
import { Button, IconButton, Menu, MenuContent, MenuItem, MenuTrigger } from '@w3d/ui';
import { DatasetDeleteDialog } from './DeleteDialog';
import { DatasetDirectory, datasetName, type Dataset } from './DatasetDirectory';
import { PreviewDialog as AccessPreview } from './access/Results';
import { SourceShares } from './access/shares/SourceShares';
import { useDataPermissions } from './access/permissions';
import { PreviewDialog as ModelPreview } from './models/Preview';
import { savedModelHref } from './models/source-navigation';
import './access/styles.css';
import './models/styles.css';

export function DatasetLibrary() {
    const [params] = useSearchParams(), location = useLocation();
    const permissions = useDataPermissions();
    const [revision, setRevision] = useState(0);
    const [preview, setPreview] = useState<Dataset>(), [removing, setRemoving] = useState<Dataset>(), [sharing, setSharing] = useState<Dataset>();
    const sourceId = params.get('datasourceId') || undefined;
    const fileSourceId = params.get('tab') === 'file' ? sourceId : undefined;
    if (location.pathname !== '/glrich/datamanagement') {
        const modelId = params.get('modelId');
        if (location.pathname === '/glrich/data-query-test' && modelId) return <Navigate replace to={savedModelHref(modelId)} />;
        const scoped = ['dataaccess', 'data-access'].includes(location.pathname.split('/').pop() || '') && (params.has('sourceType') || params.has('source') || params.has('manageHttpSources'));
        return <Navigate replace to={{ pathname: scoped ? '/glrich/dataaccess/manage' : '/glrich/datamanagement', search: location.search, hash: location.hash }} />;
    }
    const href = (item: Dataset) => item.kind === 'model' ? savedModelHref(item.value.id) : '/glrich/dataaccess/edit/' + encodeURIComponent(item.value.id!);
    return <main className="access-page workspace-list-page dataset-library" aria-label="数据集">
        {permissions.permissions.error && <p className="form-error" role="alert">{permissions.permissions.error} <Button onClick={permissions.permissions.reload}>重试权限</Button></p>}
        <DatasetDirectory key={sourceId} revision={revision} modelSourceId={sourceId} fileSourceId={fileSourceId}
            management={{ canManage: permissions.canManage, editable: item => item.kind === 'model' ? item.value.editable : permissions.owns(item.value.ownerId),
                refresh: () => setRevision(value => value + 1) }}
            actions={<>
                {sourceId && <Button asChild><Link to="/glrich/datamanagement">全部数据集</Link></Button>}
                <Button asChild><Link to="/glrich/dataaccess/manage">管理来源</Link></Button>
                {permissions.canManage && <Button asChild variant="primary"><Link to="/glrich/dataaccess/new"><Plus size={16} />新建数据集</Link></Button>}
            </>}
            renderName={item => <Link className="project-name" draggable={false} to={href(item)}>{datasetName(item)}</Link>}
            renderAction={(item, ambiguous, transferActions) => <div className="access-actions">
                <IconButton label={'预览 ' + datasetName(item)} disabled={item.value.status !== 1 || ambiguous} onClick={() => setPreview(item)}><Eye size={15} /></IconButton>
                {permissions.canManage && (item.kind === 'model' ? item.value.editable : permissions.owns(item.value.ownerId)) && <Menu>
                    <MenuTrigger asChild><IconButton label={datasetName(item) + '的操作'}><MoreHorizontal size={16} /></IconButton></MenuTrigger>
                    <MenuContent align="end"><MenuItem asChild><Link to={href(item)}>编辑</Link></MenuItem>
                        {transferActions}
                        {item.kind === 'access' && <MenuItem onSelect={() => setSharing(item)}>分享</MenuItem>}
                        <MenuItem danger onSelect={() => setRemoving(item)}>删除</MenuItem>
                    </MenuContent></Menu>}
            </div>} />
        {preview?.kind === 'access' && <AccessPreview model={preview.value} close={() => setPreview(undefined)} />}
        {preview?.kind === 'model' && <ModelPreview model={preview.value} allowCondition={permissions.canManage} close={() => setPreview(undefined)} />}
        {sharing?.kind === 'access' && sharing.value.id && <SourceShares kind="access" source={{ id: sharing.value.id, name: datasetName(sharing) }}
            actor={permissions.user} close={() => setSharing(undefined)} />}
        {removing && <DatasetDeleteDialog items={[removing]} close={() => setRemoving(undefined)}
            done={() => { setRemoving(undefined); setRevision(value => value + 1); }} />}
    </main>;
}
