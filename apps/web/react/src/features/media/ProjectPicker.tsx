import { useState, type FormEvent } from 'react';
import { Button, Dialog, DialogContent, EmptyState, Input, Spinner } from '@w3d/ui';
import { fetchProjects, type Project } from '../../api/projects';
import { useResource } from '../data/useResource';
import './resource-page.css';

export function ResourceProjectPicker({ choose, close, guard, description = '选择要管理资源的项目。' }: { choose: (project: Project) => void; close: () => void; guard: () => void; description?: string }) {
    const [query, setQuery] = useState(''), [keyword, setKeyword] = useState(''), [page, setPage] = useState(1);
    const result = useResource(JSON.stringify({ keyword, page }), async signal => {
        guard();
        const value = await fetchProjects({ pageNum: page, pageSize: 10, projectName: keyword || undefined }, signal);
        guard();
        return value;
    });
    const search = (event: FormEvent) => { event.preventDefault(); setPage(1); setKeyword(query.trim()); result.reload(); };
    return <Dialog open onOpenChange={open => { if (!open) close(); }}><DialogContent title="选择项目" description={description} className="resource-project-dialog">
        <form className="resource-project-dialog__search" onSubmit={search}>
            <Input aria-label="搜索项目" placeholder="搜索项目名称" value={query} onChange={event => setQuery(event.target.value)} />
            <Button type="submit">搜索</Button>
        </form>
        {result.error ? <EmptyState title="项目读取失败" description={result.error} action={<Button onClick={result.reload}>重试</Button>} /> :
            result.loading ? <div className="resource-page__loading"><Spinner label="读取项目" /></div> :
            !result.data?.records.length ? <EmptyState title="没有匹配的项目" /> :
            <div className="resource-project-dialog__list">{result.data.records.map(project => <button type="button" key={project.id} onClick={() => {
                try { guard(); choose(project); } catch { close(); }
            }}><strong>{project.projectName}</strong><span>{project.description || (project.projectType === '3d' ? '三维项目' : '二维项目')}</span></button>)}</div>}
        <footer className="resource-project-dialog__footer"><span>共 {result.data?.total || 0} 个项目</span><Button size="sm" disabled={result.loading || page <= 1} onClick={() => setPage(value => value - 1)}>上一页项目</Button>
            <span>{page} / {Math.max(1, result.data?.pages || 0)}</span><Button size="sm" disabled={result.loading || !result.data || page >= result.data.pages} onClick={() => setPage(value => value + 1)}>下一页项目</Button></footer>
    </DialogContent></Dialog>;
}
