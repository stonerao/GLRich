import { useRef, useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, FormField, Input, Spinner } from '@w3d/ui';
import { readToken } from '../../../api/client';
import { deleteProjectTemplate, updateProjectTemplate, type ProjectTemplate } from '../../../api/project-templates';
import { useAction } from '../../data/useResource';

export function TemplateManage({ template, mode, close, changed }: { template: ProjectTemplate; mode: 'edit' | 'toggle' | 'delete'; close(): void; changed(): void }) {
    const action = useAction(), token = useRef(readToken());
    const [name, setName] = useState(template.templateName), [description, setDescription] = useState(template.templateDesc || '');
    const [cover, setCover] = useState(template.coverImage || ''), [category, setCategory] = useState(template.category || ''), [tags, setTags] = useState(template.tags?.join(', ') || '');
    const enable = mode === 'toggle' && template.status === 'DISABLED', title = mode === 'edit' ? '编辑模板信息' : mode === 'delete' ? '删除模板' : enable ? '启用内置模板' : '停用内置模板';
    const submit = (event: FormEvent) => {
        event.preventDefault();
        void action.run(async () => {
            if (token.current !== readToken()) throw Error('登录身份已变化，请重新打开管理窗口');
            if (mode === 'edit') return updateProjectTemplate({ id: template.id, templateName: name.trim(), templateDesc: description.trim(), coverImage: cover.trim(), category: category.trim(), tags: tags.split(/[,，]/).map(tag => tag.trim()).filter(Boolean) });
            if (enable) return updateProjectTemplate({ id: template.id, status: 'ENABLED' });
            return deleteProjectTemplate(template.id);
        }, () => { changed(); close(); });
    };
    return <Dialog open onOpenChange={open => { if (!open && !action.busy) close(); }}><DialogContent title={title} description={mode === 'edit' ? '更新模板的展示信息，内容绑定到已有发布版本。' : '已从该模板创建的工程继续保留。'}>
        <form onSubmit={submit}>{mode === 'edit' ? <>
            <FormField label="模板名称">{props => <Input {...props} required autoFocus maxLength={255} disabled={action.busy} value={name} onChange={event => setName(event.target.value)} />}</FormField>
            <FormField label="模板说明">{props => <Input {...props} maxLength={1000} disabled={action.busy} value={description} onChange={event => setDescription(event.target.value)} />}</FormField>
            <FormField label="封面地址">{props => <Input {...props} maxLength={500} disabled={action.busy} value={cover} onChange={event => setCover(event.target.value)} />}</FormField>
            <FormField label="分类">{props => <Input {...props} maxLength={100} disabled={action.busy} value={category} onChange={event => setCategory(event.target.value)} />}</FormField>
            <FormField label="标签（逗号分隔）">{props => <Input {...props} disabled={action.busy} value={tags} onChange={event => setTags(event.target.value)} />}</FormField>
        </> : <p>确认{mode === 'delete' ? '删除' : enable ? '启用' : '停用'}「{template.templateName}」？</p>}
            {action.error && <p role="alert" className="form-error">{action.error}</p>}<div className="dialog-actions"><Button disabled={action.busy} onClick={close}>取消</Button><Button type="submit" variant={mode !== 'edit' && !enable ? 'danger' : 'primary'} disabled={action.busy || !template.canManage || mode === 'edit' && !name.trim()}>{action.busy && <Spinner />}{mode === 'edit' ? '保存信息' : '确认' + (mode === 'delete' ? '删除' : enable ? '启用' : '停用')}</Button></div>
        </form>
    </DialogContent></Dialog>;
}
