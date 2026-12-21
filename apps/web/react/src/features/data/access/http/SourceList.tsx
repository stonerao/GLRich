import { Globe } from 'lucide-react';
import { Button, EmptyState, Spinner } from '@w3d/ui';
import type { HttpSource } from '../../../../api/http-sources';

export function HttpSourceList({ sources, selected, loading, error, select, retry }: {
    sources?: HttpSource[]; selected: string; loading: boolean; error: string;
    select: (id: string) => void; retry: () => void;
}) {
    return <nav aria-label="HTTP数据来源" className="access-source-list">
        <Button variant={!selected ? 'secondary' : 'ghost'} aria-pressed={!selected} onClick={() => select('')}><Globe size={16} />独立 HTTP 请求</Button>
        {loading ? <Spinner label="读取HTTP来源" /> : error ? <EmptyState title="HTTP来源读取失败" description={error} action={<Button onClick={retry}>重试来源</Button>} /> : <>
            {sources?.map(source => <button className="access-source" key={source.id} aria-pressed={selected === source.id} onClick={() => select(source.id)}><Globe size={16} /><span>{source.sourceName}<small>{source.status !== 1 ? '已停用' : source.authMode === 'exchange' ? '接口认证' : source.authMode === 'static' ? '固定凭据' : '无认证'}</small></span></button>)}
            {!sources?.length && <p className="muted">可继续使用独立请求，或添加来源以统一管理认证。</p>}
        </>}
    </nav>;
}
