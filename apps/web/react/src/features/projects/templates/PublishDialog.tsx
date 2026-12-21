import { useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Select, Spinner } from '@w3d/ui';
import { ApiError, readToken } from '../../../api/client';
import { createProjectTemplate, type ProjectTemplate } from '../../../api/project-templates';
import type { Project } from '../../../api/projects';
import { useAction } from '../../data/useResource';

export function TemplatePublishDialog({ project, close, view }: { project: Project; close(): void; view(name: string, id?: string): void }) {
    const action = useAction(), token = useRef(readToken());
    const [name, setName] = useState(project.projectName), [description, setDescription] = useState(project.description || '');
    const [cover, setCover] = useState(project.coverImage || ''), [category, setCategory] = useState(''), [tags, setTags] = useState('');
    const [visibility, setVisibility] = useState<'LOGIN_VISIBLE' | 'PRIVATE'>('LOGIN_VISIBLE');
    const [created, setCreated] = useState<ProjectTemplate | null>(null), [uncertain, setUncertain] = useState(false);
    const disabled = action.busy || uncertain;
    const visit = () => {
        if (token.current !== readToken()) { action.setError('登录身份已变化，请切回原账号查看模板'); return; }
        view(created?.templateName || name.trim(), created?.id);
    };
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void action.run(async () => {
            if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开设为模板窗口');
            if (!project.currentPublishedReleaseId) throw Error('请刷新项目列表以读取当前发布版本');
            try {
                const result = await createProjectTemplate({ projectId: project.id, expectedReleaseId: project.currentPublishedReleaseId, templateName: name.trim(), templateDesc: description.trim(), coverImage: cover.trim(), category: category.trim(), tags: tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean), visibility });
                if (token.current !== readToken() || !result?.id) { setUncertain(true); throw Error('创建结果尚未确认，请切回原账号核对用户模板'); }
                return result;
            } catch (reason) {
                if (reason instanceof ApiError && (reason.status === 0 || reason.status >= 500)) setUncertain(true);
                throw reason;
            }
        }, setCreated);
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={created ? '模板已创建' : '设为模板'} description="模板绑定创建时的当前已发布版本，后续发布产生的新版本需另建模板。">
        {created ? <>
            <p role="status">「{created.templateName}」已加入用户模板。</p>
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
            <div className="dialog-actions"><Button onClick={close}>关闭</Button><Button variant="primary" onClick={visit}>查看模板</Button></div>
        </> : <form onSubmit={submit}>
            <p className="muted">来源工程「{project.projectName}」 · 已发布版本 v{project.currentPublishedVersionNo}</p>
            <FormField label="模板名称">{props => <Input {...props} required autoFocus maxLength={100} disabled={disabled} value={name} onChange={event => setName(event.target.value)} />}</FormField>
            <FormField label="可见范围">{props => <Select {...props} label="可见范围" disabled={disabled} value={visibility} onValueChange={value => setVisibility(value as typeof visibility)} options={[{ value: 'LOGIN_VISIBLE', label: '登录用户可见' }, { value: 'PRIVATE', label: '仅自己可见' }]} />}</FormField>
            <FormField label="模板说明">{props => <Input {...props} maxLength={300} disabled={disabled} value={description} onChange={event => setDescription(event.target.value)} />}</FormField>
            <FormField label="封面地址">{props => <Input {...props} maxLength={500} disabled={disabled} value={cover} onChange={event => setCover(event.target.value)} />}</FormField>
            <FormField label="分类">{props => <Input {...props} maxLength={50} disabled={disabled} value={category} onChange={event => setCategory(event.target.value)} />}</FormField>
            <FormField label="标签（逗号分隔）">{props => <Input {...props} disabled={disabled} value={tags} onChange={event => setTags(event.target.value)} />}</FormField>
            {action.error && <p role="alert" className="form-error">{action.error}</p>}
            {uncertain && <p role="status">请求结果尚未确认，请先查看用户模板后再决定是否新建。</p>}
            <div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button>{uncertain ? <Button variant="primary" onClick={visit}>查看用户模板</Button> : <Button type="submit" variant="primary" disabled={action.busy || !name.trim()}>{action.busy && <Spinner />}创建模板</Button>}</div>
        </form>}
    </DialogContent></Dialog>;
}
