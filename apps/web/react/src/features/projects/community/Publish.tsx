import { useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Spinner } from '@w3d/ui';
import { ApiError, readToken } from '../../../api/client';
import { submitCommunity, type CommunityItem } from '../../../api/project-community';
import type { Project } from '../../../api/projects';
import { useAction } from '../../data/useResource';

export function CommunityPublish({ project, close, view }: { project: Project; close(): void; view(name: string, id?: string): void }) {
    const action = useAction(), token = useRef(readToken());
    const [title, setTitle] = useState(project.projectName), [description, setDescription] = useState(project.description || '');
    const [cover, setCover] = useState(project.coverImage || ''), [category, setCategory] = useState(''), [tags, setTags] = useState('');
    const [created, setCreated] = useState<CommunityItem | null>(null), [uncertain, setUncertain] = useState(false);
    const disabled = action.busy || uncertain;
    const visit = () => {
        if (token.current !== readToken()) { action.setError('登录身份已变化，请切回原账号查看社区作品'); return; }
        view(created?.title || title.trim(), created?.id);
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void action.run(async () => {
            if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开提交窗口');
            if (!project.currentPublishedReleaseId) throw Error('请刷新项目列表以读取当前发布版本');
            try {
                const result = await submitCommunity({ projectId: project.id, expectedReleaseId: project.currentPublishedReleaseId, title: title.trim(), description: description.trim(), coverImage: cover.trim(), category: category.trim(), tags: tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean) });
                if (token.current !== readToken() || !result?.id) { setUncertain(true); throw Error('提交结果尚未确认，请切回原账号核对社区作品'); }
                return result;
            } catch (reason) {
                if (reason instanceof ApiError && (reason.status === 0 || reason.status >= 500)) setUncertain(true);
                throw reason;
            }
        }, setCreated);
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={created ? '已提交社区' : '提交到社区中心'} description="社区作品绑定当前已发布版本，登录用户可浏览并复制。">
        {created ? <><p role="status">「{created.title}」已提交到社区中心。</p><div className="dialog-actions"><Button onClick={close}>关闭</Button><Button variant="primary" onClick={visit}>查看社区作品</Button></div></> : <form onSubmit={submit}>
            <p className="muted">来源工程「{project.projectName}」 · 已发布版本 v{project.currentPublishedVersionNo}</p>
            <FormField label="作品名称">{props => <Input {...props} required autoFocus maxLength={100} disabled={disabled} value={title} onChange={event => setTitle(event.target.value)} />}</FormField>
            <FormField label="作品说明">{props => <Input {...props} maxLength={300} disabled={disabled} value={description} onChange={event => setDescription(event.target.value)} />}</FormField>
            <FormField label="封面地址">{props => <Input {...props} maxLength={500} disabled={disabled} value={cover} onChange={event => setCover(event.target.value)} />}</FormField>
            <FormField label="分类">{props => <Input {...props} maxLength={50} disabled={disabled} value={category} onChange={event => setCategory(event.target.value)} />}</FormField>
            <FormField label="标签（逗号分隔）">{props => <Input {...props} disabled={disabled} value={tags} onChange={event => setTags(event.target.value)} />}</FormField>
            {action.error && <p role="alert" className="form-error">{action.error}</p>}{uncertain && <p role="status">提交结果尚未确认，请先到社区中心核对。</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button>{uncertain ? <Button variant="primary" onClick={visit}>查看社区作品</Button> : <Button type="submit" variant="primary" disabled={action.busy || !title.trim()}>{action.busy && <Spinner />}提交社区</Button>}</div>
        </form>}
    </DialogContent></Dialog>;
}
