import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Search } from 'lucide-react';
import { Button, EmptyState, Input, Select, Spinner } from '@w3d/ui';
import { readToken } from '../../api/client';
import { fetchFonts, type FontResource } from '../../api/fonts';
import { PageAssetProvider } from '../../api/assets/provider';
import { assertActor } from '../organization/authority';
import { useResource } from '../data/useResource';
import { FontCard } from './Card';
import { FontDetails } from './Details';
import { FontManage } from './Manage';
import { fontCategories } from './files';
import { useWorkspacePermission } from '../../app/permissions';
import './styles.css';
import './page.css';

function FontManagementPage({ actor }: { actor: string }) {
    const [category, setCategory] = useState('all'), [query, setQuery] = useState(''), [keyword, setKeyword] = useState('');
    const [page, setPage] = useState(1), [size, setSize] = useState(12), [preview, setPreview] = useState('');
    const [operation, setOperation] = useState<FontResource | 'upload' | null>(null);
    const [details, setDetails] = useState<{ font: FontResource; mode: 'preview' | 'details' } | null>(null);
    const [revisions, setRevisions] = useState<Record<string, number>>({}), [identityValid, setIdentityValid] = useState(() => readToken() === actor);
    useEffect(() => {
        const sync = () => setIdentityValid(readToken() === actor);
        sync();
        window.addEventListener('storage', sync);
        window.addEventListener('focus', sync);
        document.addEventListener('visibilitychange', sync);
        return () => {
            window.removeEventListener('storage', sync);
            window.removeEventListener('focus', sync);
            document.removeEventListener('visibilitychange', sync);
        };
    }, [actor]);
    const guard = () => assertActor(actor, true);
    const params = { category: category === 'all' ? undefined : category, keyword, current: page, size };
    const result = useResource(JSON.stringify(params), async signal => {
        guard();
        const value = await fetchFonts(params, signal);
        guard();
        return value;
    }, identityValid);
    if (!identityValid) return <main className="font-page workspace-list-page"><EmptyState title="登录身份已变化" description="请重新打开字体管理。" /></main>;
    const search = (event: FormEvent) => { event.preventDefault(); setPage(1); setKeyword(query.trim()); result.reload(); };
    const changed = (removed?: string) => {
        if (removed && result.data?.records.length === 1 && page > 1) setPage(page - 1);
        else result.reload();
    };
    const pages = Math.max(1, result.data?.pages || Math.ceil((result.data?.total || 0) / size));
    return <PageAssetProvider><main className="font-page workspace-list-page" aria-label="字体管理">
        <div className="workspace-list-toolbar"><form className="font-page__filters workspace-list-filters" onSubmit={search}>
            <Select label="字体分类" value={category} options={fontCategories} onValueChange={value => { setCategory(value); setPage(1); }} />
            <Input aria-label="搜索字体名称或字体族" placeholder="搜索字体名称或字体族" value={query} onChange={event => setQuery(event.target.value)} />
            <Button type="submit"><Search size={15} />搜索</Button>
            <Button onClick={() => { setCategory('all'); setQuery(''); setKeyword(''); setPage(1); result.reload(); }}>重置</Button>
            <Input aria-label="字体预览文字" placeholder="输入预览文字" value={preview} onChange={event => setPreview(event.target.value)} />
        </form><div className="workspace-list-actions"><Button variant="primary" onClick={() => setOperation('upload')}><Plus size={16} />上传字体</Button></div></div>
        {result.error ? <EmptyState title="字体列表读取失败" description={result.error} action={<Button onClick={result.reload}>重试</Button>} /> :
            result.loading ? <div className="font-page__loading"><Spinner showLabel label="读取字体" /></div> :
            !result.data?.records.length ? <EmptyState title="没有匹配的字体" description="调整筛选条件，或上传字体文件。" action={<Button onClick={() => setOperation('upload')}>上传字体</Button>} /> :
            <div className="font-page__grid">{result.data.records.map(font => <FontCard key={font.id} font={font} text={preview} revision={revisions[font.id] || 0}
                preview={() => setDetails({ font, mode: 'preview' })} details={() => setDetails({ font, mode: 'details' })} remove={() => setOperation(font)}
                retry={() => setRevisions(current => ({ ...current, [font.id]: (current[font.id] || 0) + 1 }))} />)}</div>}
        <footer className="workspace-list-pagination"><span>共 {result.data?.total || 0} 个字体</span><div>
            <Select label="每页字体数" value={String(size)} disabled={result.loading} options={[12, 24, 36, 48].map(value => ({ value: String(value), label: value + ' / 页' }))}
                onValueChange={value => { setSize(Number(value)); setPage(1); }} />
            <Button size="sm" disabled={result.loading || page <= 1} onClick={() => setPage(value => value - 1)}>上一页</Button>
            <span>{page} / {pages}</span>
            <Button size="sm" disabled={result.loading || page >= pages} onClick={() => setPage(value => value + 1)}>下一页</Button>
        </div></footer>
        {operation && <FontManage target={operation} changed={changed} guard={guard} close={() => setOperation(null)} />}
        {details && <FontDetails font={details.font} mode={details.mode} text={preview} guard={guard} close={() => setDetails(null)} />}
    </main></PageAssetProvider>;
}

export function FontManagementRoute() {
    const permission = useWorkspacePermission();
    if (permission.loading) return <div className="font-page__loading"><Spinner label="读取字体管理权限" /></div>;
    if (permission.error) return <EmptyState title={permission.identityChanged ? '登录状态已变化' : '字体管理权限读取失败'} description={permission.error} action={permission.identityChanged ? undefined : <Button onClick={permission.retry}>重试</Button>} />;
    if (!permission.allows('datamanagement:font')) return <EmptyState title="没有字体管理权限" description="请联系管理员开通字体管理权限。" />;
    return <FontManagementPage actor={permission.actor} />;
}
