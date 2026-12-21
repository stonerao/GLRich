import { Link, useParams, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../app/auth';
import { ApprovalReview } from './releases/ApprovalReview';

function ProjectApprovalRoute({ mode }: { mode: 'collaborator' | 'page' | 'project' | 'asset' }) {
    const { projectId = '' } = useParams(), { user } = useAuth(), [query] = useSearchParams();
    const approvalId = query.get('approval');
    if (projectId && approvalId) return <ApprovalReview key={projectId + ':' + approvalId + ':' + user?.id}
        projectId={projectId} approvalId={approvalId} mode={mode} />;
    return <main className="workspace-list-page"><h1>找不到审批请求</h1><Link to="/glrich/items">返回项目</Link></main>;
}

export function CollaboratorApprovalRoute() {
    return <ProjectApprovalRoute mode="collaborator" />;
}

export function PageApprovalRoute() {
    return <ProjectApprovalRoute mode="page" />;
}

export function ProjectDeleteApprovalRoute() {
    return <ProjectApprovalRoute mode="project" />;
}

export function AssetDeleteApprovalRoute() {
    return <ProjectApprovalRoute mode="asset" />;
}

export function LibraryApprovalRoute() {
    const { user } = useAuth(), [query] = useSearchParams();
    const approvalId = query.get('approval');
    if (approvalId) return <ApprovalReview key={approvalId + ':' + user?.id} approvalId={approvalId} mode="library" />;
    return <main className="workspace-list-page"><h1>找不到审批请求</h1><Link to="/glrich/component-combination">返回组件库</Link></main>;
}
