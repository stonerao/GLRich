import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Button, EmptyState, FormField, Input } from '@w3d/ui';
import { ApiError, readToken } from '../../../api/client';
import { createProjectPage } from '../../../api/pages';
import type { Project } from '../../../api/projects';
import { projectMutationUncertain } from '../../../features/projects/mutation';
import { createPageOperation, type PageOperation } from './operation';

export function EmptyProject({ project, actor, opened, reload }: { project: Project; actor: string; opened: (pageUid: string) => void; reload: () => void }) {
    const [name, setName] = useState('首页'), [busy, setBusy] = useState(false), [error, setError] = useState(''), [check, setCheck] = useState(false);
    const operation = useRef<PageOperation | null>(null);
    useEffect(() => () => operation.current?.abort(), []);
    const submit = async (event: FormEvent) => {
        event.preventDefault();
        const pageName = name.trim(), expectedRevision = project.draftRevision;
        if (operation.current || check || !pageName) return;
        if (readToken() !== actor) { setError('登录身份已变化，请重新打开工程。'); setCheck(true); return; }
        if (typeof expectedRevision !== 'number' || !Number.isSafeInteger(expectedRevision) || expectedRevision < 1) {
            setError('工程版本缺失，请重新读取工程。'); setCheck(true); return;
        }
        const current = createPageOperation(); operation.current = current;
        setBusy(true); setError('');
        try {
            const receipt = await current.run(signal => createProjectPage({ projectId: project.id, pageName,
                width: project.defaultWidth ?? 1920, height: project.defaultHeight ?? 1080, inheritProjectResponsive: true, expectedRevision, isHome: 1 }, signal));
            opened(receipt.pageUid);
        } catch (reason) {
            if (current.signal.aborted) return;
            const recheck = readToken() !== actor || reason instanceof ApiError && reason.status === 409 || projectMutationUncertain(reason);
            setCheck(recheck);
            setError(recheck ? '请重新读取工程，确认首页是否已创建。' : reason instanceof Error ? reason.message : '创建首页失败');
        } finally {
            if (operation.current === current) operation.current = null;
            if (!current.signal.aborted) setBusy(false);
        }
    };
    return <EmptyState title={project.projectName} description="项目中还没有页面。创建首页后即可进入画布。" action={<form onSubmit={submit}>
        <FormField label="页面名称">{props => <Input {...props} required maxLength={100} value={name} disabled={busy || check}
            onChange={event => setName(event.target.value)} />}</FormField>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="dialog-actions"><Button asChild><Link to="/glrich/items">返回项目</Link></Button>
            {check ? <Button type="button" variant="primary" onClick={reload}>重新读取工程</Button> :
                <Button type="submit" variant="primary" loading={busy} disabled={!name.trim()}>创建首页</Button>}</div>
    </form>} />;
}
