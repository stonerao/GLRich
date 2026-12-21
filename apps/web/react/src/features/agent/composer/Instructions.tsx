import { useEffect, useState } from 'react';
import { Button, Dialog, DialogContent, Spinner, Textarea } from '@w3d/ui';
import { extensionRequest } from '../../../desktop/extensions/api';

interface FileState { text: string; revision: string }
const template = (project: boolean) => [
    '# GLRich ' + (project ? '项目' : '工作台') + '指令',
    '',
    '- 优先结合当前' + (project ? '项目、页面和选中对象' : '工作区与可访问项目') + '回答。',
    '- 有多个同名目标时，先请我选择。',
    '- 修改完成后，说明变更内容和验证结果。',
].join('\n');

export function Instructions({ projectId, close }: { projectId?: string; close: (message?: string) => void }) {
    const [original, setOriginal] = useState<FileState>(), [text, setText] = useState(''), [error, setError] = useState('');
    const [saving, setSaving] = useState(false), [revision, reload] = useState(0);
    const scope = projectId ? '当前项目' : '当前工作台';
    useEffect(() => {
        const controller = new AbortController();
        setError(''); setOriginal(undefined);
        void extensionRequest<FileState>('/instructions', 'POST', { projectId }, controller.signal)
            .then(file => {
                if (controller.signal.aborted) return;
                setOriginal(file); setText(file.text || template(Boolean(projectId)));
            }).catch(reason => { if (!controller.signal.aborted) setError(reason.message); });
        return () => controller.abort();
    }, [projectId, revision]);
    const save = async () => {
        if (!original || saving) return;
        setSaving(true); setError('');
        try {
            const file = await extensionRequest<FileState>('/instructions', 'POST', { projectId, revision: original.revision, text: text.trim() });
            close(file.text ? scope + '的 AGENTS.md 已保存' : scope + '的指令已停用');
        } catch (reason) {
            setError(reason instanceof Error ? reason.message : '保存失败');
            setSaving(false);
        }
    };
    return <Dialog open onOpenChange={open => { if (!open && !saving) close(); }}>
        <DialogContent title={original?.text ? '编辑 AGENTS.md' : '初始化 AGENTS.md'}
            description={scope + ' · 仅保存在本机当前账号下。后续发起的编辑规划与问答会将这些指令发给所选模型，请勿填写密钥。'}>
            {original ? <div className="agent-instructions">
                <Textarea aria-label="AGENTS.md 指令" rows={9} autoFocus maxLength={4000} disabled={saving} value={text}
                    onChange={event => setText(event.target.value)} />
                <div><small>{text.length} / 4000</small><Button size="sm" variant="ghost" disabled={saving}
                    onClick={() => setText(template(Boolean(projectId)))}>恢复模板</Button></div>
            </div> : !error && <Spinner label="读取指令" />}
            {error && <div role="alert" className="form-error">{error} <Button size="sm" onClick={() => reload(value => value + 1)}>重新读取</Button></div>}
            <div className="agent-command-actions">
                <Button disabled={saving} onClick={() => close()}>取消</Button>
                <Button variant="primary" disabled={!original || text.trim() === original.text || saving} onClick={() => void save()}>
                    {saving ? '保存中…' : !text.trim() && original?.text ? '清空并停用' : '保存指令'}
                </Button>
            </div>
        </DialogContent>
    </Dialog>;
}
