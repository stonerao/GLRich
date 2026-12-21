import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Badge, Button, FormField, Input, Spinner } from '@w3d/ui';
import { formatReleaseDate } from '@w3d/editor-w3d-react/host';
import { ApiError, readToken, requestData } from '../../../api/client';
import { useAction, useResource } from '../../data/useResource';
import { assertActor } from '../../organization/authority';
import './styles.css';

const labels = {
    pending: '待审批', succeeded: '已执行', rejected: '已拒绝', cancelled: '已撤回', expired: '已过期', failed: '执行失败',
};
type Receipt = ({
    action: 'release.publish'; expectedCurrentReleaseId: string | null;
} | {
    action: 'release.restore-draft'; expectedRevision: number;
} | ShareApproval | CollaboratorApproval | PageDeleteApproval | ProjectDeleteApproval | AssetDeleteApproval | LibraryPublishApproval | CommunityApproval | TemplateApproval | DataAccessApproval | ModelGraphApproval | ModelQueryApproval | FileSchemaApproval | DbConnectionApproval) & {
    status: keyof typeof labels;
    versionName?: string;
    versionNo?: number;
    releaseId?: string;
    operationId: string;
    expiresAt: string;
    resolvedAt?: string;
    result?: { communityId?: string; templateId?: string; version?: number };
    error?: { code: string; message: string };
};
type ShareSettings = {
    releaseId: string; name: string | null; expireAt: string | null; maxVisits: number | null;
    hasPassword: boolean; active: boolean;
};
type ShareApproval =
    | { action: 'share.create'; next: ShareSettings; protection: 'none' | 'set' }
    | { action: 'share.update'; before: ShareSettings; next: ShareSettings; protection: 'keep' | 'set' | 'clear'; shareId: string; linkCount: number }
    | { action: 'share.revoke'; before: ShareSettings; shareId: string; linkCount: number };
type CollaboratorRecord = {
    id: string; targetType: 'USER' | 'ROLE' | 'DEPT' | 'REGION'; targetId: string; targetName: string;
    permission: 'VIEW' | 'EDIT'; enabled: boolean; remark: string; roleGrantConfirmed?: boolean;
};
type CollaboratorApproval =
    | { action: 'collaborator.grant'; before: CollaboratorRecord | null; next: CollaboratorRecord; roleMemberCount?: number }
    | { action: 'collaborator.revoke'; before: CollaboratorRecord };
type PageDeleteApproval = {
    action: 'page.delete'; pageUid: string; pageName: string; pageRole: string; isHome: boolean; expectedRevision: number;
};
type AssetDeleteApproval = {
    action: 'asset.delete'; assetId: string; assetKind: 'model' | 'resource';
    assetName: string; assetType: string; assetVersion: string | null; fileSize: number;
};
type LibraryPublishApproval = {
    action: 'library.publish'; libraryKind: 'combination' | 'custom-component';
    componentId: string; componentName: string; currentVersion: number; nextVersion: number;
};
type CommunityListing = {
    title: string; description: string | null; coverImage: string | null; category: string | null;
    tags: string[]; status: string; visibility: string; creatorName: string | null;
};
type CommunityApproval = { action: 'community.submit'; before: (CommunityListing & { id: string }) | null; next: CommunityListing };
type TemplateListing = Omit<CommunityListing, 'title'> & { name: string };
type TemplateApproval = { next: TemplateListing } & (
    | { action: 'template.create'; before: null }
    | { action: 'template.update'; before: TemplateListing; templateId: string }
);
type DataAccessSettings = {
    name: string; remark: string | null; enabled: boolean; sourceType: string; source: string;
    table: string | null; folderId: string | null; resultType: string;
    fields: { name: string; alias: string | null; type: string | null }[];
    parameters: { name: string; required: boolean; type: string | null; hasDefault: boolean }[];
    mode?: 'sql' | 'http'; endpoint?: { id: string; name: string };
};
type DataAccessApproval = { action: 'data-access.update' | 'data-access.configure-query'; accessId: string; accessCode: string; before: DataAccessSettings; next: DataAccessSettings };
type ModelGraphSettings = {
    name: string; description: string | null; enabled: boolean; type: string; sourceId: string; sourceKind: string | null;
    database: string | null; groupId: string | null; table: string;
    joins: { type: string; table: string; column: string; fromTable: string; fromColumn: string }[];
    fields: { name: string; label: string | null; table: string; column: string; type: string | null; role: string; aggregation: string | null; calculated: boolean; visible: boolean }[];
    parameters: { name: string; type: string; required: boolean; hasDefault: boolean }[];
};
type ModelGraphApproval = { action: 'data-model.update-graph'; modelId: string; expectedVersion: number; before: ModelGraphSettings; next: ModelGraphSettings };
type ModelQuerySettings = {
    name: string; description: string | null; enabled: boolean; type: string;
    sourceId: string; sourceKind: string | null; groupId: string | null; endpoint: { id: string; name: string } | null;
    fields: { name: string; label: string | null; column: string; type: string | null; visible: boolean }[];
    parameters: ModelGraphSettings['parameters'];
};
type ModelQueryApproval = {
    action: 'data-model.configure-query'; modelId: string; expectedVersion: number; statementChanged: boolean;
    before: ModelQuerySettings; next: ModelQuerySettings;
};
type DbConnectionApproval = {
    action: 'db-source.configure'; sourceId: string; sourceName: string; dbCode: string; dbType: string;
    profile: { id: string; name: string; dbType: string }; changesTarget: boolean;
    dependencies: { models: number; accesses: number; shares: number; opaque: number; tables: number };
};
type FileSchemaApproval = {
    action: 'file-source.schema-update'; sourceId: string; sourceName: string; expectedVersion: number; mode: 'append' | 'replace';
    dependencies: { models: number; accesses: number; folders: number };
    sheets: {
        tableName: string; sheetName: string; rowsBefore: number; inputRows: number;
        added: { field: string; type: string }[]; removed: { field: string; type: string }[];
        changed: { field: string; before: string; after: string }[];
    }[];
};
type ProjectDeleteApproval = {
    action: 'project.delete';
    expectedRevision: number;
    impact: {
        pageCount: number; retainedReleaseCount: number; unreferencedReleaseCount: number;
        shareCount: number; templateCount: number; communityCount: number; legacyShareCount: number;
    };
};
type Review = Receipt & { projectName?: string; requesterId: string; projectType?: string; proposedStatement?: string };
const actionLabels = {
    'release.publish': '发布版本', 'release.restore-draft': '恢复草稿',
    'share.create': '创建分享', 'share.update': '更新分享', 'share.revoke': '撤销分享',
    'collaborator.grant': '授予协作权限', 'collaborator.revoke': '撤销协作授权',
    'page.delete': '删除草稿页面',
    'project.delete': '删除工程草稿',
    'asset.delete': '删除工程资源',
    'library.publish': '发布组件',
    'community.submit': '提交社区作品',
    'template.create': '创建模板', 'template.update': '更新模板',
    'data-access.update': '更新数据接入',
    'data-access.configure-query': '更换 SQL 或 HTTP 接入',
    'data-model.update-graph': '更新模型查询结构',
    'data-model.configure-query': '更换模型查询定义',
    'file-source.schema-update': '调整文件来源表结构',
    'db-source.configure': '更换数据库连接',
};
const actionDetails = {
    'release.publish': '批准后，工程的线上入口会使用此版本快照。',
    'release.restore-draft': '批准后，此快照会覆盖工程的当前草稿。',
    'share.create': '批准后，持有分享地址的访问者可按以下设置查看固定快照。',
    'share.update': '批准后，分享和所属短链将按批准的设置提供访问，已有访问凭证失效。',
    'share.revoke': '批准后，分享和所属短链将停止访问，已有访问凭证失效。',
    'collaborator.grant': '批准后，以下协作权限将在此工程生效。',
    'collaborator.revoke': '批准后，以下授权记录将移除，实际权限会按其他有效授权重新计算。',
    'page.delete': '批准后将从当前工程草稿移除此页面。若目标为首页，系统会按页面规则选取新的首页。',
    'project.delete': '批准后将删除此工程的作者草稿。模板、社区、分享等仍在使用的固定版本会保留，旧分享将先归档。',
    'asset.delete': '批准后会重新检查草稿和发布引用。删除登记成功后，后台回收此资源的文件。',
    'library.publish': '批准后，此版本会进入站点组件库，供有权访问组件库的用户使用。',
    'community.submit': '批准后，站点社区用户可以浏览和复制这个固定版本。',
    'template.create': '批准后，以下固定版本将按所选可见范围加入模板库。',
    'template.update': '批准后，模板库将采用以下资料和启用状态。',
    'data-access.update': '批准后，绑定此接入的工程和已发布快照会使用以下配置。',
    'data-access.configure-query': '批准后，绑定此接入的工程和已发布快照会使用新的查询定义。请核对输出字段和必填参数。',
    'data-model.update-graph': '批准后，引用此模型的工程和已发布快照会使用以下结构。输出字段变更可能需要重新绑定组件。',
    'data-model.configure-query': '批准后，引用此模型的工程和已发布快照会使用以下查询定义。输出字段变更可能需要重新绑定组件。',
    'file-source.schema-update': '批准后，申请人可用原文件和已批准的计划提交更新。执行时会再次校验字段引用，并保留来源旧版本备份。',
    'db-source.configure': '批准后，引用此来源的数据模型和接入会使用新连接。工程及已发布快照在读取这些引用时也会使用新连接。',
};
const isShareApproval = (receipt: Receipt): receipt is Receipt & ShareApproval =>
    receipt.action === 'share.create' || receipt.action === 'share.update' || receipt.action === 'share.revoke';

function FileSchemaDiff({ receipt }: { receipt: FileSchemaApproval }) {
    const { models, accesses, folders } = receipt.dependencies;
    return <div>
        <p>来源「{receipt.sourceName}」版本 {receipt.expectedVersion} · {receipt.mode === 'append' ? '追加' : '替换'}</p>
        <p>已核对 {models} 个数据模型、{accesses} 个数据接入和 {folders} 个关联文件夹。</p>
        {receipt.sheets.map(sheet => <div key={sheet.tableName}>
            <h4>{sheet.sheetName}</h4>
            <p>现有 {sheet.rowsBefore} 行，输入 {sheet.inputRows} 行</p>
            <ul>
                {sheet.added.map(field => <li key={'add-' + field.field}>新增 {field.field}（{field.type}）</li>)}
                {sheet.removed.map(field => <li key={'remove-' + field.field}>删除 {field.field}（{field.type}）</li>)}
                {sheet.changed.map(field => <li key={'change-' + field.field}>{field.field} 从 {field.before} 改为 {field.after}</li>)}
            </ul>
        </div>)}
    </div>;
}

function CollaboratorDiff({ receipt }: { receipt: CollaboratorApproval }) {
    const { before } = receipt;
    const next = receipt.action === 'collaborator.grant' ? receipt.next : null;
    const target = receipt.action === 'collaborator.grant' ? receipt.next : receipt.before;
    const targetTypeName = { USER: '用户', ROLE: '角色', DEPT: '历史部门', REGION: '历史区域' }[target.targetType];
    const permissionLabel = (row: CollaboratorRecord | null) => {
        if (!row) return '无授权记录';
        const active = row.enabled && (row.targetType === 'USER' || (row.targetType === 'ROLE' && row.roleGrantConfirmed));
        return (row.permission === 'EDIT' ? '可编辑' : '可查看') + (active ? '（记录已启用）' : '（未生效）');
    };
    return <>
        <dl className="project-release-summary">
            <div><dt>目标类型</dt><dd>{targetTypeName}</dd></div>
            <div><dt>目标名称</dt><dd>{target.targetName}</dd></div>
            <div><dt>目标 ID</dt><dd>{target.targetId}</dd></div>
            <div><dt>授权记录 ID</dt><dd>{target.id}</dd></div>
        </dl>
        {receipt.action === 'collaborator.grant' && receipt.roleMemberCount !== undefined &&
            <p>此角色预检时有 {receipt.roleMemberCount} 名成员。授权对现有及后续角色成员生效，成员的直接授权优先。</p>}
        {receipt.action === 'collaborator.grant' && target.targetType === 'USER' && <p>这条直接授权优先于角色授权。</p>}
        <div className="project-table-wrap"><table className="project-table">
            <thead><tr><th>设置</th><th>当前</th><th>审批通过后</th></tr></thead>
            <tbody>
                <tr><th scope="row">授权</th><td>{permissionLabel(before)}</td><td>{permissionLabel(next)}</td></tr>
                <tr><th scope="row">备注</th><td>{before?.remark || '无'}</td><td>{next?.remark || '无'}</td></tr>
            </tbody>
        </table></div>
    </>;
}

function ShareDiff({ receipt }: { receipt: ShareApproval }) {
    const before = 'before' in receipt ? receipt.before : undefined;
    const next = receipt.action === 'share.revoke' ? { ...receipt.before, active: false } : receipt.next;
    const values = (value: ShareSettings) => [
        value.name || '未命名', value.releaseId, value.expireAt ? formatReleaseDate(value.expireAt) : '不限',
        value.maxVisits ?? '不限', value.hasPassword ? '需访问密码' : '凭链接直接访问', value.active ? '启用' : '停用',
    ];
    const rows = ['名称', '快照 ID', '访问有效期', '访问上限', '访问保护', '启用状态'];
    const prior = before ? values(before) : [], proposed = values(next);
    return <>
        {'shareId' in receipt && <p className="muted">分享 {receipt.shareId} · 现有短链 {receipt.linkCount} 条</p>}
        <div className="project-table-wrap"><table className="project-table">
            <thead><tr><th>设置</th>{before && <th>当前</th>}<th>审批通过后</th></tr></thead>
            <tbody>{rows.map((label, index) => <tr key={label}><th scope="row">{label}</th>{before && <td>{prior[index]}</td>}<td>{proposed[index]}</td></tr>)}</tbody>
        </table></div>
        {receipt.action === 'share.update' && receipt.protection === 'set' && <p className="muted">此次更新将设置新的访问密码。</p>}
    </>;
}

function PublicationDiff({ receipt }: { receipt: CommunityApproval | TemplateApproval }) {
    const { before, next } = receipt;
    const community = receipt.action === 'community.submit';
    const values = (listing: CommunityListing | TemplateListing) => [
        'title' in listing ? listing.title : listing.name, listing.description || '无', listing.category || '无',
        listing.tags.join('、') || '无', listing.coverImage || '无', listing.creatorName || '无',
        listing.status === 'ENABLED' ? '启用' : community ? '已下架' : '停用',
        listing.visibility === 'PUBLIC' ? '站点社区公开' : listing.visibility === 'LOGIN_VISIBLE' ? '站点登录可见' : '仅创建者可见',
    ];
    const previous = before ? values(before) : [];
    const proposed = values(next);
    const rows = [community ? '作品名称' : '模板名称', '说明', '分类', '标签', '封面地址', '作者', '状态', '可见范围'];
    return <div className="project-table-wrap"><table className="project-table">
        <thead><tr><th>{community ? '作品资料' : '模板资料'}</th>{before && <th>当前</th>}<th>审批通过后</th></tr></thead>
        <tbody>{rows.map((label, index) => <tr key={label}>
            <th scope="row">{label}</th>{before && <td>{previous[index]}</td>}<td>{proposed[index]}</td>
        </tr>)}</tbody>
    </table></div>;
}

function DataAccessDiff({ receipt, statement }: { receipt: DataAccessApproval; statement?: string }) {
    const values = (settings: DataAccessSettings) => [
        settings.name, settings.remark || '无', settings.enabled ? '启用' : '停用',
        `${settings.sourceType === 'file' ? '文件来源' : settings.sourceType === 'http' ? 'HTTP 来源' : '数据库'} · ${settings.source}`,
        settings.endpoint ? `${settings.endpoint.name} · ${settings.endpoint.id}` : settings.mode === 'sql' ? 'SQL 查询' : settings.table || '无',
        settings.folderId || '未分类', settings.resultType === 'object' ? '对象' : '列表',
        settings.fields.map(({ name, alias, type }) => `${name}${alias ? ' → ' + alias : ''}${type ? '（' + type + '）' : ''}`).join('、') || '无',
        settings.parameters.map(({ name, required, hasDefault }) => `${name}（${required ? '必填' : '可选'}${hasDefault ? '，有默认值' : ''}）`).join('、') || '无',
    ];
    const rows = ['名称', '说明', '状态', '来源', '查询目标', '文件夹 ID', '结果结构', '输出字段', '筛选参数'];
    return <>
        <SettingsDiff caption="接入配置" rows={rows} previous={values(receipt.before)} proposed={values(receipt.next)} />
        {statement && <details open><summary>候选 SQL</summary><pre style={{ overflow: 'auto', maxHeight: '18rem' }}>{statement}</pre></details>}
    </>;
}

function ModelGraphDiff({ receipt }: { receipt: ModelGraphApproval }) {
    const values = (settings: ModelGraphSettings) => [
        settings.name, settings.description || '无', settings.enabled ? '启用' : '停用',
        settings.type === 'AGGREGATION' ? '统计模型' : '明细模型',
        `${settings.sourceKind || '已有来源'} · ${settings.sourceId}`, settings.database || '来源默认库', settings.groupId || '未分组',
        settings.table || '无', settings.joins.map(join => `${join.type} · ${join.fromTable}.${join.fromColumn} = ${join.table}.${join.column}`).join('、') || '无',
        settings.fields.map(field => {
            const expression = field.calculated ? '计算字段' : `${field.table}.${field.column}`;
            const type = field.type ? ` · ${field.type}` : '';
            const role = field.role === 'MEASURE' ? '度量' : '维度';
            return `${field.name}${field.label ? `（${field.label}）` : ''} ← ${expression}${type} · ${field.aggregation && field.aggregation !== 'NONE' ? field.aggregation : role}${field.visible ? '' : ' · 隐藏'}`;
        }).join('、') || '沿用事实表字段',
        settings.parameters.map(({ name, type, required, hasDefault }) => `${name}（${type}，${required ? '必填' : '可选'}${hasDefault ? '，有默认值' : ''}）`).join('、') || '无',
    ];
    const rows = ['名称', '说明', '状态', '模型类型', '来源', '数据库', '分组 ID', '事实表', '关联', '输出字段', '查询参数'];
    return <SettingsDiff caption="模型查询结构" rows={rows} previous={values(receipt.before)} proposed={values(receipt.next)} />;
}

function ModelQueryDiff({ receipt, statement }: { receipt: ModelQueryApproval; statement?: string }) {
    const values = (settings: ModelQuerySettings) => [
        settings.name, settings.description || '无', settings.enabled ? '启用' : '停用', settings.type,
        `${settings.sourceKind || '已有来源'} · ${settings.sourceId}`, settings.groupId || '未分组',
        settings.endpoint ? `${settings.endpoint.name} · ${settings.endpoint.id}` : '无',
        settings.fields.map(field => `${field.name} ← ${field.column}${field.type ? ` · ${field.type}` : ''}${field.visible ? '' : ' · 隐藏'}`).join('、') || '无',
        settings.parameters.map(parameter => `${parameter.name}（${parameter.type}，${parameter.required ? '必填' : '可选'}${parameter.hasDefault ? '，有默认值' : ''}）`).join('、') || '无',
    ];
    const rows = ['名称', '说明', '状态', '类型', '来源', '文件夹 ID', 'API 端点', '输出字段', '查询参数'];
    return <>
        <SettingsDiff caption="查询定义" rows={rows} previous={values(receipt.before)} proposed={values(receipt.next)} />
        {statement && <details open={receipt.statementChanged}>
            <summary>{receipt.statementChanged ? '候选 SQL（内容已更换）' : '候选 SQL'}</summary>
            <pre style={{ overflow: 'auto', maxHeight: '18rem' }}>{statement}</pre>
        </details>}
    </>;
}

function SettingsDiff({ caption, rows, previous, proposed }: { caption: string; rows: string[]; previous: string[]; proposed: string[] }) {
    return <div className="project-table-wrap"><table className="project-table">
        <thead><tr><th>{caption}</th><th>当前</th><th>审批通过后</th></tr></thead>
        <tbody>{rows.map((label, index) => <tr key={label}>
            <th scope="row">{label}</th><td>{previous[index]}</td><td>{proposed[index]}</td>
        </tr>)}</tbody>
    </table></div>;
}

async function approvalApi<T>(path: string, config?: Parameters<typeof requestData>[1]) {
    try {
        return await requestData<T>(path, config);
    } catch (error) {
        if (error instanceof ApiError) {
            const fields = error.body.error;
            if (fields && typeof fields === 'object' && 'message' in fields && typeof fields.message === 'string') throw Error(fields.message);
        }
        throw error;
    }
}

export function ApprovalReview({ projectId = '', approvalId, mode = 'release' }: { projectId?: string; approvalId: string; mode?: 'release' | 'share' | 'collaborator' | 'page' | 'project' | 'asset' | 'library' }) {
    const navigate = useNavigate();
    const [actor] = useState(readToken), [outcome, setOutcome] = useState<Receipt>(), [password, setPassword] = useState('');
    const project = encodeURIComponent(projectId);
    const modes = {
        release: { api: '/project-release/' + project, back: '/glrich/releases/' + project, label: '版本', backLabel: '返回版本管理' },
        share: { api: '/project-share-v2/projects/' + project, back: '/glrich/shares/' + project, label: '分享', backLabel: '返回分享管理' },
        collaborator: { api: '/project/' + project + '/collaborator', back: '/glrich/items', label: '协作', backLabel: '返回项目' },
        page: { api: '/project/' + project + '/page', back: '/glrich/items', label: '页面', backLabel: '返回项目' },
        project: { api: '/project/' + project, back: '/glrich/items', label: '工程', backLabel: '返回项目' },
        asset: { api: '/project/' + project + '/assets', back: '/glrich/items', label: '资源', backLabel: '返回项目' },
        library: { api: '/cli/library', back: '/glrich/component-combination', label: '组件库', backLabel: '返回组件库' },
    };
    const section = modes[mode];
    const path = section.api + '/cli-approvals/' + encodeURIComponent(approvalId);
    const resource = useResource(path, signal => approvalApi<Review>(path, { signal }));
    const action = useAction(), review = resource.data, receipt = outcome ?? review;
    const releaseId = receipt?.releaseId;
    const needsPassword = Boolean(receipt && 'protection' in receipt && receipt.protection === 'set');
    const decide = (decision: 'approve' | 'reject') => void action.run(async () => {
        assertActor(actor, true);
        return approvalApi<Receipt>(path, { method: 'POST', data: {
            decision, ...(decision === 'approve' && needsPassword ? { password } : {}),
        } });
    }, value => { setPassword(''); if (readToken() === actor) setOutcome(value); });
    const previewRoute = review?.projectType === '3d' ? 'w3d-preview' : review?.projectType === '2d' ? 'chart/preview' : '';
    const title = 'CLI ' + section.label + '审批';
    const libraryPath = receipt?.action === 'library.publish' ? (receipt.libraryKind === 'combination'
        ? '/glrich/component-combination/editor/' + encodeURIComponent(receipt.componentId)
        : '/glrich/custom-component?editId=' + encodeURIComponent(receipt.componentId)) : '';
    const back = receipt?.action === 'library.publish' && receipt.libraryKind === 'custom-component' ? '/glrich/custom-component' : section.back;

    return <main className="workspace-list-page project-releases" aria-label={title} aria-busy={resource.loading || action.busy}>
        <header className="workspace-list-toolbar">
            <h1>{title}</h1>
            <div className="workspace-list-actions">
                <Button onClick={() => { void navigate(back); }}>{section.backLabel}</Button>
                <Button disabled={resource.loading || action.busy} onClick={() => { setOutcome(undefined); action.setError(''); resource.reload(); }}>刷新</Button>
            </div>
        </header>
        {resource.loading && <Spinner showLabel label="读取审批请求" />}
        {resource.error && <p role="alert" className="form-error">{resource.error}</p>}
        {receipt && review && <section className="project-release-approval">
            <div className="section-heading">
                <h2>{actionLabels[receipt.action]}</h2>
                <Badge tone={receipt.status === 'succeeded' ? 'success' : 'neutral'}>{receipt.action === 'file-source.schema-update' && receipt.status === 'succeeded' ? '已批准' : labels[receipt.status]}</Badge>
            </div>
            <p>{actionDetails[receipt.action]}</p>
            <dl className="project-release-summary">
                {review.projectName && <div><dt>工程</dt><dd>{review.projectName}</dd></div>}
                {receipt.action === 'library.publish' && <>
                    <div><dt>组件名称</dt><dd>{receipt.componentName}</dd></div>
                    <div><dt>组件类型</dt><dd>{receipt.libraryKind === 'combination' ? '组件组合' : '自定义组件'}</dd></div>
                    <div><dt>组件 ID</dt><dd>{receipt.componentId}</dd></div>
                    <div><dt>当前版本</dt><dd>{receipt.currentVersion ? 'v' + receipt.currentVersion : '尚未发布'}</dd></div>
                    <div><dt>待发布版本</dt><dd>v{receipt.nextVersion}</dd></div>
                </>}
                {receipt.releaseId && <div><dt>目标版本</dt><dd>{receipt.versionName}（#{receipt.versionNo}）</dd></div>}
                {receipt.action === 'release.publish' && <div><dt>预检时的线上版本 ID</dt><dd>{receipt.expectedCurrentReleaseId ?? '尚未发布'}</dd></div>}
                {receipt.action === 'release.restore-draft' && <div><dt>待覆盖的草稿版本</dt><dd>{receipt.expectedRevision}</dd></div>}
                {receipt.action === 'page.delete' && <>
                    <div><dt>待删除页面</dt><dd>{receipt.pageName || '未命名'}</dd></div>
                    <div><dt>页面标识</dt><dd>{receipt.pageUid}</dd></div>
                    <div><dt>预检版本</dt><dd>{receipt.expectedRevision}</dd></div>
                    <div><dt>页面类型</dt><dd>{receipt.pageRole === 'control' ? '操作页' : receipt.isHome ? '展示页 · 首页' : '展示页'}</dd></div>
                </>}
                {receipt.action === 'project.delete' && <>
                    <div><dt>工程 ID</dt><dd>{projectId}</dd></div>
                    <div><dt>预检版本</dt><dd>{receipt.expectedRevision}</dd></div>
                    <div><dt>草稿页面</dt><dd>{receipt.impact.pageCount}</dd></div>
                    <div><dt>现有固定版本</dt><dd>{receipt.impact.retainedReleaseCount} 保留 · {receipt.impact.unreferencedReleaseCount} 待清理</dd></div>
                    <div><dt>发布引用</dt><dd>{receipt.impact.templateCount} 模板 · {receipt.impact.communityCount} 社区 · {receipt.impact.shareCount} 分享</dd></div>
                    <div><dt>待归档旧分享</dt><dd>{receipt.impact.legacyShareCount}</dd></div>
                </>}
                {receipt.action === 'asset.delete' && <>
                    <div><dt>待删除资源</dt><dd>{receipt.assetName}</dd></div>
                    <div><dt>资源 ID</dt><dd>{receipt.assetId}</dd></div>
                    <div><dt>资源类型</dt><dd>{receipt.assetKind === 'model' ? '模型' : receipt.assetType}</dd></div>
                    <div><dt>文件大小</dt><dd>{receipt.fileSize.toLocaleString('zh-CN')} 字节</dd></div>
                    <div><dt>固定版本</dt><dd>{receipt.assetVersion ?? '历史资源'}</dd></div>
                </>}
                <div><dt>过期时间</dt><dd>{formatReleaseDate(receipt.expiresAt)}</dd></div>
                {receipt.releaseId && <div><dt>快照 ID</dt><dd>{receipt.releaseId}</dd></div>}
                {receipt.action === 'community.submit' && receipt.result?.communityId &&
                    <div><dt>社区作品 ID</dt><dd>{receipt.result.communityId}</dd></div>}
                {receipt.action === 'template.update' && <div><dt>模板 ID</dt><dd>{receipt.templateId}</dd></div>}
                {receipt.action === 'template.create' && receipt.result?.templateId && <div><dt>模板 ID</dt><dd>{receipt.result.templateId}</dd></div>}
                {(receipt.action === 'data-access.update' || receipt.action === 'data-access.configure-query') && <>
                    <div><dt>接入 ID</dt><dd>{receipt.accessId}</dd></div>
                    <div><dt>接入编码</dt><dd>{receipt.accessCode}</dd></div>
                </>}
                {(receipt.action === 'data-model.update-graph' || receipt.action === 'data-model.configure-query') && <>
                    <div><dt>数据模型 ID</dt><dd>{receipt.modelId}</dd></div>
                    <div><dt>预检版本</dt><dd>{receipt.expectedVersion}</dd></div>
                    {receipt.result?.version !== undefined && <div><dt>保存版本</dt><dd>{receipt.result.version}</dd></div>}
                </>}
                <div><dt>申请人账号 ID</dt><dd>{review.requesterId}</dd></div>
                <div><dt>操作 ID</dt><dd>{receipt.operationId}</dd></div>
                {receipt.resolvedAt && <div><dt>处理时间</dt><dd>{formatReleaseDate(receipt.resolvedAt)}</dd></div>}
            </dl>
            {isShareApproval(receipt) && <ShareDiff receipt={receipt} />}
            {(receipt.action === 'community.submit' || receipt.action === 'template.create' || receipt.action === 'template.update') && <PublicationDiff receipt={receipt} />}
            {(receipt.action === 'data-access.update' || receipt.action === 'data-access.configure-query') && <DataAccessDiff receipt={receipt} statement={review.proposedStatement} />}
            {receipt.action === 'data-model.update-graph' && <ModelGraphDiff receipt={receipt} />}
            {receipt.action === 'data-model.configure-query' && <ModelQueryDiff receipt={receipt} statement={review.proposedStatement} />}
            {receipt.action === 'file-source.schema-update' && <FileSchemaDiff receipt={receipt} />}
            {receipt.action === 'db-source.configure' && <div>
                <p>来源「{receipt.sourceName}」 · {receipt.dbCode} · {receipt.dbType}</p>
                <p>预设「{receipt.profile.name}」 · {receipt.profile.id} · {receipt.profile.dbType}</p>
                <p>{receipt.changesTarget ? '切换数据库目标' : '更换当前目标的连接凭据'}</p>
                <p>关联 {receipt.dependencies.models} 个模型、{receipt.dependencies.accesses} 个接入和 {receipt.dependencies.shares} 项来源共享，已核对 {receipt.dependencies.tables} 张关联表。</p>
                {receipt.dependencies.opaque > 0 && <p>有 {receipt.dependencies.opaque} 项引用无法校验具体表结构。</p>}
            </div>}
            {(receipt.action === 'collaborator.grant' || receipt.action === 'collaborator.revoke') && <CollaboratorDiff receipt={receipt} />}
            {receipt.status === 'pending' && needsPassword && <FormField label="新访问密码">
                {props => <Input {...props} type="password" autoComplete="new-password" maxLength={128} value={password}
                    disabled={action.busy} onChange={event => setPassword(event.target.value)} />}
            </FormField>}
            {receipt.error && <p className="form-error" role="alert">{receipt.error.message}（{receipt.error.code}）</p>}
            {action.error && <p className="form-error" role="alert">{action.error}</p>}
            <div className="dialog-actions">
                {libraryPath && <Button disabled={action.busy} onClick={() => { void navigate(libraryPath); }}>打开组件</Button>}
                {previewRoute && releaseId && <Button disabled={action.busy} onClick={() => {
                    const params = new URLSearchParams({ releaseId });
                    void navigate('/glrich/' + previewRoute + '/' + encodeURIComponent(projectId) + '?' + params);
                }}>预览目标版本</Button>}
                {receipt.status === 'pending' && <>
                    <Button disabled={action.busy} onClick={() => decide('reject')}>拒绝</Button>
                    <Button variant="primary" disabled={action.busy || (needsPassword && !password)} onClick={() => decide('approve')}>
                        {receipt.action === 'release.publish' ? '批准并发布' : receipt.action === 'release.restore-draft' ? '批准并恢复' : '批准' + actionLabels[receipt.action]}
                    </Button>
                </>}
            </div>
        </section>}
    </main>;
}
