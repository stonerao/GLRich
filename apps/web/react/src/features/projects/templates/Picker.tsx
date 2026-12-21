import { useState } from 'react';
import { Badge, Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { fetchProjectTemplates, type ProjectTemplate } from '../../../api/project-templates';
import { useResource } from '../../data/useResource';
import { ProjectCover } from '../ProjectCover';

export function TemplatePicker({ selected, disabled, choose }: { selected: ProjectTemplate | null; disabled: boolean; choose(template: ProjectTemplate): void }) {
    const [keyword, setKeyword] = useState(selected?.templateName || ''), [type, setType] = useState<string>(selected?.projectType === '2d' || selected?.projectType === '3d' ? selected.projectType : 'all'), [source, setSource] = useState<string>(selected?.source || 'BUILTIN'), [page, setPage] = useState(1);
    const query = { pageNum: page, pageSize: 6, keyword: keyword || undefined, projectType: type === 'all' ? undefined : type, source: source === 'all' ? undefined : source as 'BUILTIN' | 'USER' };
    const list = useResource(JSON.stringify(query), signal => fetchProjectTemplates(query, signal));
    return <section className="project-template-picker" aria-label="选择项目模板">
        <div className="project-template-filters"><Input aria-label="搜索项目模板" placeholder="搜索模板名称…" disabled={disabled} value={keyword} onChange={event => { setKeyword(event.target.value); setPage(1); }} />
            <Select label="模板类型" disabled={disabled} value={type} onValueChange={value => { setType(value); setPage(1); }} options={[{ value: 'all', label: '全部类型' }, { value: '2d', label: '二维可视化' }, { value: '3d', label: '三维场景' }]} />
            <Select label="模板来源" disabled={disabled} value={source} onValueChange={value => { setSource(value); setPage(1); }} options={[{ value: 'BUILTIN', label: '内置模板' }, { value: 'USER', label: '用户模板' }, { value: 'all', label: '全部来源' }]} /></div>
        <div className="project-template-results" aria-busy={list.loading}>
            {list.loading ? <div className="list-loading"><Spinner label="读取项目模板" /></div> : list.error ? <EmptyState title="模板读取失败" description={list.error} action={<Button disabled={disabled} onClick={list.reload}>重试</Button>} /> : !list.data?.records.length ? <EmptyState title="没有匹配的模板" description="调整搜索、类型或来源后再试。" /> : list.data.records.map(template =>
                <Button type="button" key={template.id} variant="ghost" className="project-template-option" aria-pressed={selected?.id === template.id && selected.releaseId === template.releaseId} disabled={disabled || template.status !== 'ENABLED'} onClick={() => choose(template)}>
                    <ProjectCover project={{ projectName: template.templateName, projectType: template.projectType === '3d' ? '3d' : '2d', coverImage: template.coverImage }} />
                    <span className="project-template-copy"><strong>{template.templateName}</strong><span>{template.templateDesc || template.category || '可视化项目模板'}</span><span><Badge>{template.projectType === '3d' ? '3D' : '2D'}</Badge>{template.source === 'BUILTIN' ? '内置' : '用户'}{template.scenario ? ' · ' + template.scenario : ''}</span></span>
                </Button>)}
        </div>
        <footer className="project-pagination"><span>共 {list.data?.total ?? 0} 个模板</span><div><Button size="sm" disabled={disabled || list.loading || page <= 1} onClick={() => setPage(value => value - 1)}>上一页</Button><span>{page} / {Math.max(1, list.data?.pages || 1)}</span><Button size="sm" disabled={disabled || list.loading || page >= (list.data?.pages || 1)} onClick={() => setPage(value => value + 1)}>下一页</Button></div></footer>
    </section>;
}
